import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiError, fetchProduct, fetchProductReviews, submitProductReview } from '../lib/api'
import type { Product, ProductReviewsResponse, Variant } from '../types'
import { formatDate, formatPrice, SOURCE_LABELS } from '../lib/format'
import { uniqueSorted } from '../lib/productHelpers'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { QuantityInput } from '../components/ui/QuantityInput'
import { FullPageSpinner, Spinner } from '../components/ui/Spinner'
import { EmptyState } from '../components/ui/EmptyState'
import { StarRating } from '../components/ui/StarRating'
import { WishlistButton } from '../components/ui/WishlistButton'
import { usePageMeta } from '../hooks/usePageMeta'

type Attr = 'size' | 'color' | 'shade'

function findBestVariant(variants: Variant[], selection: Partial<Record<Attr, string>>): Variant | undefined {
  const exact = variants.find((v) =>
    (['size', 'color', 'shade'] as Attr[]).every((attr) => {
      const wanted = selection[attr]
      if (wanted === undefined) return true
      return (v[attr] ?? undefined) === wanted
    }),
  )
  return exact
}

export function ProductDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { addItem } = useCart()
  const { user, isAuthenticated } = useAuth()

  const [product, setProduct] = useState<Product | null>(null)
  usePageMeta(product?.title, product?.description ?? undefined)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selection, setSelection] = useState<Partial<Record<Attr, string>>>({})
  const [quantity, setQuantity] = useState(1)
  const [justAdded, setJustAdded] = useState(false)
  const [galleryIndex, setGalleryIndex] = useState(0)

  const [reviewsData, setReviewsData] = useState<ProductReviewsResponse | null>(null)
  const [isLoadingReviews, setIsLoadingReviews] = useState(true)
  const [reviewRating, setReviewRating] = useState(0)
  const [reviewComment, setReviewComment] = useState('')
  const [isSubmittingReview, setIsSubmittingReview] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    setIsLoading(true)
    setError(null)
    fetchProduct(id)
      .then((data) => {
        setProduct(data)
        const primary = data.variants.find((v) => v.stock > 0) ?? data.variants[0]
        if (primary) {
          setSelection({
            size: primary.size ?? undefined,
            color: primary.color ?? undefined,
            shade: primary.shade ?? undefined,
          })
        }
      })
      .catch((err) => setError(err?.message ?? 'No se pudo cargar el producto.'))
      .finally(() => setIsLoading(false))
  }, [id])

  useEffect(() => {
    if (!id) return
    setIsLoadingReviews(true)
    fetchProductReviews(id)
      .then(setReviewsData)
      .catch(() => setReviewsData(null))
      .finally(() => setIsLoadingReviews(false))
  }, [id])

  const attrOptions = useMemo(() => {
    if (!product) return { size: [], color: [], shade: [] }
    return {
      size: uniqueSorted(product.variants.map((v) => v.size)),
      color: uniqueSorted(product.variants.map((v) => v.color)),
      shade: uniqueSorted(product.variants.map((v) => v.shade)),
    }
  }, [product])

  const selectedVariant = useMemo(() => {
    if (!product) return undefined
    return findBestVariant(product.variants, selection) ?? product.variants[0]
  }, [product, selection])

  const galleryImages = useMemo(() => {
    if (!selectedVariant) return []
    if (selectedVariant.image_urls && selectedVariant.image_urls.length > 1) return selectedVariant.image_urls
    if (selectedVariant.image_url) return [selectedVariant.image_url]
    return []
  }, [selectedVariant])

  useEffect(() => {
    setQuantity(1)
    setJustAdded(false)
    setGalleryIndex(0)
  }, [selectedVariant?.id])

  const alreadyReviewed = useMemo(() => {
    if (!user || !reviewsData) return false
    return reviewsData.reviews.some((r) => r.user_id === user.id)
  }, [user, reviewsData])

  // Product structured data (schema.org) for search engines - no head-management
  // library is installed here, so this injects/updates a single <script> tag
  // directly rather than pulling in react-helmet for just this one use.
  useEffect(() => {
    if (!product || !selectedVariant) return

    const jsonLd: Record<string, unknown> = {
      '@context': 'https://schema.org/',
      '@type': 'Product',
      name: product.title,
      description: product.description ?? undefined,
      image: galleryImages.length > 0 ? galleryImages : undefined,
      brand: product.brand ? { '@type': 'Brand', name: product.brand } : undefined,
      sku: selectedVariant.sku,
      offers: {
        '@type': 'Offer',
        price: selectedVariant.sale_price,
        priceCurrency: 'USD',
        availability:
          selectedVariant.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        url: window.location.href,
      },
    }

    if (reviewsData && reviewsData.review_count > 0 && reviewsData.average_rating !== null) {
      jsonLd.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: reviewsData.average_rating,
        reviewCount: reviewsData.review_count,
      }
    }

    const script = document.createElement('script')
    script.type = 'application/ld+json'
    script.text = JSON.stringify(jsonLd)
    document.head.appendChild(script)

    return () => {
      document.head.removeChild(script)
    }
  }, [product, selectedVariant, galleryImages, reviewsData])

  async function handleSubmitReview(e: FormEvent) {
    e.preventDefault()
    if (!product || reviewRating < 1) return
    setReviewError(null)
    setIsSubmittingReview(true)
    try {
      await submitProductReview(product.id, {
        rating: reviewRating,
        ...(reviewComment.trim() ? { comment: reviewComment.trim() } : {}),
      })
      // Re-fetch rather than patch state locally, so the average and count
      // reflect exactly what the server computed.
      const fresh = await fetchProductReviews(product.id)
      setReviewsData(fresh)
      setReviewRating(0)
      setReviewComment('')
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        setReviewError(err.message || 'Ya dejaste una reseña para este producto.')
      } else if (err instanceof ApiError && err.status === 422) {
        setReviewError('La calificación debe estar entre 1 y 5.')
      } else {
        setReviewError(err instanceof Error ? err.message : 'No se pudo enviar tu reseña.')
      }
    } finally {
      setIsSubmittingReview(false)
    }
  }

  function pickAttr(attr: Attr, value: string) {
    if (!product) return
    const nextSelection = { ...selection, [attr]: value }
    // If the resulting combo doesn't exist, try to find the closest valid variant that keeps this attribute.
    const match = findBestVariant(product.variants, nextSelection)
    if (match) {
      setSelection({ size: match.size ?? undefined, color: match.color ?? undefined, shade: match.shade ?? undefined })
    } else {
      const fallback = product.variants.find((v) => (v[attr] ?? undefined) === value)
      if (fallback) {
        setSelection({ size: fallback.size ?? undefined, color: fallback.color ?? undefined, shade: fallback.shade ?? undefined })
      }
    }
  }

  if (isLoading) return <FullPageSpinner />

  if (error || !product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          title="Producto no encontrado"
          description={error ?? 'Este producto ya no está disponible.'}
          action={
            <Link to="/" className="btn-primary">
              Volver al catálogo
            </Link>
          }
        />
      </div>
    )
  }

  const inStock = (selectedVariant?.stock ?? 0) > 0
  const stock = selectedVariant?.stock ?? 0

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <nav className="mb-6 text-xs text-ink-400">
        <Link to="/" className="hover:text-blush-600">
          Catálogo
        </Link>
        <span className="mx-1.5">/</span>
        <span className="text-ink-600">{product.title}</span>
      </nav>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
        <div>
          <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl bg-ink-100">
            {galleryImages.length > 0 ? (
              <img
                key={`${selectedVariant?.id}-${galleryIndex}`}
                src={galleryImages[galleryIndex]}
                alt={product.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-ink-300">
                <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M3 16l5-5 4 4 3-3 6 6" />
                </svg>
              </div>
            )}
            {galleryImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setGalleryIndex((i) => (i - 1 + galleryImages.length) % galleryImages.length)}
                  className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-ink-700 shadow-sm transition hover:bg-white"
                  aria-label="Imagen anterior"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M15 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => setGalleryIndex((i) => (i + 1) % galleryImages.length)}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-ink-700 shadow-sm transition hover:bg-white"
                  aria-label="Siguiente imagen"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </>
            )}
          </div>
          {galleryImages.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {galleryImages.map((src, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setGalleryIndex(i)}
                  className={`h-16 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition-colors ${
                    i === galleryIndex ? 'border-blush-500' : 'border-transparent hover:border-ink-200'
                  }`}
                  aria-label={`Ver imagen ${i + 1}`}
                >
                  <img src={src} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-start justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-blush-500">
              {SOURCE_LABELS[product.source] ?? product.source}
            </span>
            <WishlistButton product={product} />
          </div>
          {product.brand && <p className="mt-1 text-sm text-ink-500">{product.brand}</p>}
          <h1 className="mt-2 font-display text-3xl text-ink-900">{product.title}</h1>

          {reviewsData && reviewsData.review_count > 0 && (
            <div className="mt-2 flex items-center gap-2">
              <StarRating value={reviewsData.average_rating ?? 0} size={14} />
              <span className="text-sm text-ink-500">
                {(reviewsData.average_rating ?? 0).toFixed(1)} ({reviewsData.review_count}{' '}
                {reviewsData.review_count === 1 ? 'reseña' : 'reseñas'})
              </span>
            </div>
          )}

          <p className="mt-4 text-2xl font-semibold text-ink-900">
            {selectedVariant ? formatPrice(selectedVariant.sale_price) : '—'}
          </p>

          {product.description && (
            <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-ink-600">{product.description}</p>
          )}

          <div className="mt-6 space-y-5">
            {attrOptions.color.length > 0 && (
              <div>
                <p className="label">Color</p>
                <div className="flex flex-wrap gap-2">
                  {attrOptions.color.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => pickAttr('color', c)}
                      className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
                        selection.color === c
                          ? 'border-blush-500 bg-blush-500 text-white'
                          : 'border-ink-200 text-ink-700 hover:border-blush-400'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {attrOptions.size.length > 0 && (
              <div>
                <div className="flex items-center justify-between">
                  <p className="label">Talla</p>
                  <Link to="/size-guide" className="text-xs text-blush-600 underline">Guía de tallas</Link>
                </div>
                <div className="flex flex-wrap gap-2">
                  {attrOptions.size.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => pickAttr('size', s)}
                      className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
                        selection.size === s
                          ? 'border-blush-500 bg-blush-500 text-white'
                          : 'border-ink-200 text-ink-700 hover:border-blush-400'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {attrOptions.shade.length > 0 && (
              <div>
                <p className="label">Tono</p>
                <div className="flex flex-wrap gap-2">
                  {attrOptions.shade.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => pickAttr('shade', s)}
                      className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
                        selection.shade === s
                          ? 'border-blush-500 bg-blush-500 text-white'
                          : 'border-ink-200 text-ink-700 hover:border-blush-400'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="mt-6">
            {inStock ? (
              <p className="text-sm text-emerald-600">
                {stock <= 5 ? `¡Solo quedan ${stock} en existencia!` : 'En existencia'}
              </p>
            ) : (
              <p className="text-sm font-medium text-blush-600">Agotado temporalmente</p>
            )}
          </div>

          <div className="mt-6 flex items-center gap-4">
            <QuantityInput value={quantity} onChange={setQuantity} max={Math.max(stock, 1)} disabled={!inStock} />
            <button
              type="button"
              disabled={!inStock || !selectedVariant}
              onClick={() => {
                if (!selectedVariant) return
                addItem(product, selectedVariant, quantity)
                setJustAdded(true)
              }}
              className="btn-primary flex-1"
            >
              {inStock ? 'Añadir al carrito' : 'Agotado'}
            </button>
          </div>

          {justAdded && (
            <div className="mt-4 flex items-center justify-between rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              <span>Añadido a tu carrito.</span>
              <button type="button" onClick={() => navigate('/cart')} className="font-semibold underline">
                Ver carrito
              </button>
            </div>
          )}

          <details className="mt-8 rounded-xl border border-ink-100 p-4">
            <summary className="cursor-pointer text-sm font-medium text-ink-800">Guía de tallas</summary>
            <div className="mt-3 text-sm text-ink-500">
              <p>Las tallas pueden variar según el proveedor. Como referencia general:</p>
              <table className="mt-3 w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-ink-100 text-ink-400">
                    <th className="py-1.5 pr-4">Talla</th>
                    <th className="py-1.5 pr-4">Busto (cm)</th>
                    <th className="py-1.5 pr-4">Cintura (cm)</th>
                    <th className="py-1.5">Cadera (cm)</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['XS', '80-84', '60-64', '86-90'],
                    ['S', '85-89', '65-69', '91-95'],
                    ['M', '90-94', '70-74', '96-100'],
                    ['L', '95-99', '75-79', '101-105'],
                    ['XL', '100-104', '80-84', '106-110'],
                  ].map((row) => (
                    <tr key={row[0]} className="border-b border-ink-50">
                      {row.map((cell, i) => (
                        <td key={i} className="py-1.5 pr-4 text-ink-600">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      </div>

      <section className="mt-16 border-t border-ink-100 pt-10">
        <h2 className="font-display text-2xl text-ink-900">Reseñas</h2>

        {isLoadingReviews ? (
          <div className="mt-6 text-blush-500">
            <Spinner />
          </div>
        ) : !reviewsData || reviewsData.reviews.length === 0 ? (
          <p className="mt-4 text-sm text-ink-500">
            Aún no hay reseñas para este producto. ¡Sé la primera en dejar una!
          </p>
        ) : (
          <ul className="mt-6 divide-y divide-ink-100">
            {reviewsData.reviews.map((review) => (
              <li key={review.id} className="py-5 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-ink-900">{review.author_name}</span>
                  <span className="text-xs text-ink-400">{formatDate(review.created_at)}</span>
                </div>
                <StarRating value={review.rating} size={14} className="mt-1.5" />
                {review.comment && <p className="mt-2 text-sm leading-relaxed text-ink-600">{review.comment}</p>}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-10 rounded-2xl border border-ink-100 bg-white p-6">
          {!isAuthenticated ? (
            <p className="text-sm text-ink-600">
              <Link to="/login" className="font-medium text-blush-600 hover:underline">
                Inicia sesión
              </Link>{' '}
              para dejar una reseña.
            </p>
          ) : alreadyReviewed ? (
            <p className="text-sm text-ink-600">Ya dejaste una reseña para este producto. ¡Gracias por compartir tu opinión!</p>
          ) : (
            <form onSubmit={handleSubmitReview} className="space-y-4">
              <h3 className="font-display text-lg text-ink-900">Deja tu reseña</h3>
              <div>
                <p className="label">Calificación</p>
                <StarRating value={reviewRating} onChange={setReviewRating} size={24} />
              </div>
              <div>
                <label className="label" htmlFor="review_comment">
                  Comentario (opcional)
                </label>
                <textarea
                  id="review_comment"
                  className="input min-h-[90px]"
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Cuéntanos qué te pareció..."
                />
              </div>
              {reviewError && <p className="text-xs text-blush-600">{reviewError}</p>}
              <button type="submit" disabled={isSubmittingReview || reviewRating < 1} className="btn-primary">
                {isSubmittingReview ? <Spinner /> : 'Enviar reseña'}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}
