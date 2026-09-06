import type { ReactNode } from 'react'
import type { Category, ProductFilters, ProductSource } from '../../types'
import { CategoryNav } from './CategoryNav'
import { SOURCE_LABELS } from '../../lib/format'

interface FacetOptions {
  brands: string[]
  sizes: string[]
  colors: string[]
  sources: ProductSource[]
  maxPrice: number
}

interface FiltersSidebarProps {
  filters: ProductFilters
  onChange: (patch: Partial<ProductFilters>) => void
  onReset: () => void
  categories: Category[]
  facets: FacetOptions
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
        active
          ? 'border-blush-500 bg-blush-500 text-white'
          : 'border-ink-200 bg-white text-ink-600 hover:border-blush-300 hover:text-blush-600'
      }`}
    >
      {children}
    </button>
  )
}

export function FiltersSidebar({ filters, onChange, onReset, categories, facets }: FiltersSidebarProps) {
  const hasActiveFilters =
    !!filters.category_id ||
    !!filters.brand ||
    !!filters.size ||
    !!filters.color ||
    !!filters.source ||
    filters.min_price !== undefined ||
    filters.max_price !== undefined

  return (
    <div className="space-y-7">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg text-ink-900">Filtrar</h2>
        {hasActiveFilters && (
          <button type="button" onClick={onReset} className="text-xs font-medium text-blush-600 hover:underline">
            Limpiar todo
          </button>
        )}
      </div>

      <CategoryNav
        categories={categories}
        selectedCategoryId={filters.category_id}
        onSelect={(id) => onChange({ category_id: id })}
      />

      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Precio</h3>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            placeholder="Mín"
            value={filters.min_price ?? ''}
            onChange={(e) => onChange({ min_price: e.target.value ? Number(e.target.value) : undefined })}
            className="input py-1.5 text-sm"
          />
          <span className="text-ink-300">—</span>
          <input
            type="number"
            min={0}
            placeholder="Máx"
            value={filters.max_price ?? ''}
            onChange={(e) => onChange({ max_price: e.target.value ? Number(e.target.value) : undefined })}
            className="input py-1.5 text-sm"
          />
        </div>
        {facets.maxPrice > 0 && (
          <input
            type="range"
            min={0}
            max={Math.ceil(facets.maxPrice)}
            value={filters.max_price ?? Math.ceil(facets.maxPrice)}
            onChange={(e) => onChange({ max_price: Number(e.target.value) })}
            className="mt-3 w-full accent-blush-500"
          />
        )}
      </div>

      {facets.sources.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Tienda origen</h3>
          <div className="flex flex-wrap gap-2">
            {facets.sources.map((s) => (
              <Chip key={s} active={filters.source === s} onClick={() => onChange({ source: filters.source === s ? undefined : s })}>
                {SOURCE_LABELS[s] ?? s}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {facets.brands.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Marca</h3>
          <div className="flex flex-wrap gap-2">
            {facets.brands.map((b) => (
              <Chip key={b} active={filters.brand === b} onClick={() => onChange({ brand: filters.brand === b ? undefined : b })}>
                {b}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {facets.sizes.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Talla</h3>
          <div className="flex flex-wrap gap-2">
            {facets.sizes.map((s) => (
              <Chip key={s} active={filters.size === s} onClick={() => onChange({ size: filters.size === s ? undefined : s })}>
                {s}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {facets.colors.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Color</h3>
          <div className="flex flex-wrap gap-2">
            {facets.colors.map((c) => (
              <Chip key={c} active={filters.color === c} onClick={() => onChange({ color: filters.color === c ? undefined : c })}>
                {c}
              </Chip>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
