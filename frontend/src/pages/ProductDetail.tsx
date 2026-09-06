import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { fetchProduct } from '../lib/api'
import type { Product, Variant } from '../types'
import { formatPrice, SOURCE_LABELS } from '../lib/format'
import { uniqueSorted } from '../lib/productHelpers'
import { useCart } from '../context/CartContext'
import { QuantityInput } from '../components/ui/QuantityInput'
import { FullPageSpinner } from '../components/ui/Spinner'
import { EmptyState } from '../components/ui/EmptyState'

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

  const [product, setProduct] = useState<Product | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selection, setSelection] = useState<Partial<Record<Attr, string>>>({})
  const [quantity, setQuantity] = useState(1)
  const [justAdded, setJustAdded] = useState(false)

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

  useEffect(() => {
    setQuantity(1)
    setJustAdded(false)
  }, [selectedVariant?.id])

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
        <div className="aspect-[3/4] w-full overflow-hidden rounded-2xl bg-ink-100">
          {selectedVariant?.image_url ? (
            <img
              key={selectedVariant.id}
              src={selectedVariant.image_url}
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
        </div>

        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-blush-500">
            {SOURCE_LABELS[product.source] ?? product.source}
          </span>
          {product.brand && <p className="mt-1 text-sm text-ink-500">{product.brand}</p>}
          <h1 className="mt-2 font-display text-3xl text-ink-900">{product.title}</h1>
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
                <p className="label">Talla</p>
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
    </div>
  )
}
