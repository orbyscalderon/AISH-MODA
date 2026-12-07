import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { fetchCategories, fetchProducts } from '../lib/api'
import type { Category, Product, ProductFilters, ProductSource } from '../types'
import { useDebounce } from '../hooks/useDebounce'
import { ProductGrid } from '../components/product/ProductGrid'
import { FiltersSidebar } from '../components/product/FiltersSidebar'
import { EmptyState } from '../components/ui/EmptyState'
import { Spinner } from '../components/ui/Spinner'
import { findCategoryById, findCategoryBySlug } from '../lib/categoryHelpers'
import { uniqueSorted } from '../lib/productHelpers'
import { usePageMeta } from '../hooks/usePageMeta'

const PAGE_SIZE = 24

function parseFilters(params: URLSearchParams): ProductFilters {
  return {
    q: params.get('q') ?? undefined,
    category_id: params.get('category_id') ?? undefined,
    brand: params.get('brand') ?? undefined,
    size: params.get('size') ?? undefined,
    color: params.get('color') ?? undefined,
    source: (params.get('source') as ProductSource | null) ?? undefined,
    min_price: params.get('min_price') ? Number(params.get('min_price')) : undefined,
    max_price: params.get('max_price') ? Number(params.get('max_price')) : undefined,
  }
}

export function Home() {
  // /category/:slug is the indexable URL for a category; ?category_id= still
  // works on / for old links.
  const { slug } = useParams<{ slug?: string }>()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [categories, setCategories] = useState<Category[]>([])
  const [categoriesLoaded, setCategoriesLoaded] = useState(false)
  const slugCategory = slug ? findCategoryBySlug(categories, slug) : undefined
  const filters = useMemo(() => {
    const parsed = parseFilters(searchParams)
    if (slug) parsed.category_id = slugCategory?.id
    return parsed
  }, [searchParams, slug, slugCategory?.id])

  const [queryInput, setQueryInput] = useState(filters.q ?? '')
  const debouncedQuery = useDebounce(queryInput, 400)

  const [products, setProducts] = useState<Product[]>([])
  const [facetProducts, setFacetProducts] = useState<Product[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)

  // Sync debounced search text -> URL (?q=)
  useEffect(() => {
    if (debouncedQuery === (filters.q ?? '')) return
    const next = new URLSearchParams(searchParams)
    if (debouncedQuery) next.set('q', debouncedQuery)
    else next.delete('q')
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery])

  // Keep local input in sync if URL changes externally (e.g. navbar search)
  useEffect(() => {
    setQueryInput(filters.q ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.q])

  // Load categories once
  useEffect(() => {
    fetchCategories()
      .then(setCategories)
      .catch(() => setCategories([]))
      .finally(() => setCategoriesLoaded(true))
  }, [])

  // Old ?category=slug links -> /category/slug
  useEffect(() => {
    const legacySlug = searchParams.get('category')
    if (!legacySlug) return
    const next = new URLSearchParams(searchParams)
    next.delete('category')
    navigate({ pathname: `/category/${legacySlug}`, search: next.toString() }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // Load a broad, unfiltered sample once to derive filter facets (brand/size/color/source/price range)
  useEffect(() => {
    fetchProducts({ page: 1, page_size: 100 })
      .then(setFacetProducts)
      .catch(() => setFacetProducts([]))
  }, [])

  const facets = useMemo(() => {
    const brands = uniqueSorted(facetProducts.map((p) => p.brand))
    const sizes = uniqueSorted(facetProducts.flatMap((p) => p.variants.map((v) => v.size)))
    const colors = uniqueSorted(facetProducts.flatMap((p) => p.variants.map((v) => v.color)))
    const sources = Array.from(new Set(facetProducts.map((p) => p.source))) as ProductSource[]
    const prices = facetProducts.flatMap((p) => p.variants.map((v) => v.sale_price)).filter((n) => !Number.isNaN(n))
    const maxPrice = prices.length ? Math.max(...prices) : 0
    return { brands, sizes, colors, sources, maxPrice }
  }, [facetProducts])

  // On a category URL, wait for the slug to resolve - otherwise the whole
  // catalog flashes in first.
  const waitingForCategory = !!slug && !categoriesLoaded
  const fetchKey = JSON.stringify({ filters, waitingForCategory })

  // Fetch page 1 whenever filters change
  useEffect(() => {
    if (waitingForCategory) return
    const myRequest = ++requestId.current
    setIsLoading(true)
    setError(null)
    setPage(1)
    fetchProducts({ ...filters, page: 1, page_size: PAGE_SIZE })
      .then((data) => {
        if (myRequest !== requestId.current) return
        setProducts(data)
        setHasMore(data.length === PAGE_SIZE)
      })
      .catch((err) => {
        if (myRequest !== requestId.current) return
        setError(err?.message ?? 'No se pudieron cargar los productos.')
        setProducts([])
        setHasMore(false)
      })
      .finally(() => {
        if (myRequest === requestId.current) setIsLoading(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchKey])

  const loadMore = useCallback(async () => {
    const nextPage = page + 1
    setIsLoadingMore(true)
    try {
      const data = await fetchProducts({ ...filters, page: nextPage, page_size: PAGE_SIZE })
      setProducts((prev) => [...prev, ...data])
      setHasMore(data.length === PAGE_SIZE)
      setPage(nextPage)
    } catch {
      setHasMore(false)
    } finally {
      setIsLoadingMore(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, fetchKey])

  function handleFilterChange(patch: Partial<ProductFilters>) {
    const next = new URLSearchParams(searchParams)
    Object.entries(patch).forEach(([key, value]) => {
      if (key === 'category_id') return
      if (value === undefined || value === '') next.delete(key)
      else next.set(key, String(value))
    })
    if ('category_id' in patch) {
      // Category changes move to that category's own URL.
      next.delete('category_id')
      const target = patch.category_id ? findCategoryById(categories, patch.category_id) : undefined
      navigate({ pathname: target ? `/category/${target.slug}` : '/', search: next.toString() })
      return
    }
    setSearchParams(next, { replace: true })
  }

  function handleReset() {
    const next = new URLSearchParams()
    if (filters.q) next.set('q', filters.q)
    navigate({ pathname: '/', search: next.toString() }, { replace: true })
  }

  const activeCategory = filters.category_id ? findCategoryById(categories, filters.category_id) : undefined
  usePageMeta(
    activeCategory?.name ?? (filters.q ? `Resultados para "${filters.q}"` : undefined),
    activeCategory
      ? `Compra ${activeCategory.name} en AISH: moda y belleza seleccionadas, pago seguro y envío a domicilio.`
      : undefined,
  )

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 rounded-3xl bg-gradient-to-br from-blush-100 via-cream to-cream px-6 py-12 text-center sm:py-16">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blush-600">Nueva colección</p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-ink-900 sm:text-5xl">
          Moda y belleza que se sienten tuyas
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-sm text-ink-600 sm:text-base">
          Vestidos, maquillaje y bolsos seleccionados de las mejores tiendas del mundo, entregados en tu puerta.
        </p>
      </div>

      <div className="mb-6 sm:hidden">
        <input
          type="search"
          value={queryInput}
          onChange={(e) => setQueryInput(e.target.value)}
          placeholder="Buscar productos..."
          className="input"
        />
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[240px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <FiltersSidebar
              filters={filters}
              onChange={handleFilterChange}
              onReset={handleReset}
              categories={categories}
              facets={facets}
            />
          </div>
        </aside>

        <div>
          <details className="mb-4 rounded-xl border border-ink-100 bg-white p-4 lg:hidden">
            <summary className="cursor-pointer text-sm font-medium text-ink-800">Filtros y categorías</summary>
            <div className="mt-4">
              <FiltersSidebar
                filters={filters}
                onChange={handleFilterChange}
                onReset={handleReset}
                categories={categories}
                facets={facets}
              />
            </div>
          </details>

          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-xl text-ink-900">
              {activeCategory ? activeCategory.name : filters.q ? `Resultados para "${filters.q}"` : 'Todos los productos'}
            </h2>
            {!isLoading && <span className="text-sm text-ink-400">{products.length} artículos</span>}
          </div>

          {isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-[3/4] animate-pulse rounded-2xl bg-ink-100" />
              ))}
            </div>
          ) : error ? (
            <EmptyState
              title="No se pudieron cargar los productos"
              description={error}
            />
          ) : products.length === 0 ? (
            <EmptyState
              title="No encontramos productos"
              description="Intenta ajustar tu búsqueda o quitar algunos filtros."
              action={
                <button type="button" onClick={handleReset} className="btn-outline">
                  Limpiar filtros
                </button>
              }
            />
          ) : (
            <>
              <ProductGrid products={products} />
              {hasMore && (
                <div className="mt-10 flex justify-center">
                  <button type="button" onClick={loadMore} disabled={isLoadingMore} className="btn-secondary min-w-[160px]">
                    {isLoadingMore ? <Spinner /> : 'Cargar más'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
