import { useState } from 'react'
import type { Category } from '../../types'

interface CategoryNavProps {
  categories: Category[]
  selectedCategoryId?: string
  onSelect: (categoryId: string | undefined) => void
}

function CategoryNode({
  category,
  selectedCategoryId,
  onSelect,
  depth,
}: {
  category: Category
  selectedCategoryId?: string
  onSelect: (id: string | undefined) => void
  depth: number
}) {
  const [expanded, setExpanded] = useState(true)
  const hasChildren = category.children && category.children.length > 0
  const isSelected = selectedCategoryId === category.id

  return (
    <div>
      <div className="flex items-center">
        {hasChildren && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="mr-1 flex h-5 w-5 shrink-0 items-center justify-center text-ink-400 hover:text-ink-700"
            aria-label={expanded ? 'Contraer' : 'Expandir'}
          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              className={`transition-transform ${expanded ? 'rotate-90' : ''}`}
            >
              <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        <button
          type="button"
          onClick={() => onSelect(isSelected ? undefined : category.id)}
          style={{ paddingLeft: hasChildren ? 0 : depth === 0 ? 20 : 12 }}
          className={`flex-1 truncate rounded-md py-1.5 text-left text-sm transition-colors ${
            isSelected ? 'font-semibold text-blush-600' : 'text-ink-600 hover:text-blush-600'
          }`}
        >
          {category.name}
        </button>
      </div>
      {hasChildren && expanded && (
        <div className="ml-3 border-l border-ink-100 pl-2">
          {category.children.map((child) => (
            <CategoryNode
              key={child.id}
              category={child}
              selectedCategoryId={selectedCategoryId}
              onSelect={onSelect}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export function CategoryNav({ categories, selectedCategoryId, onSelect }: CategoryNavProps) {
  if (categories.length === 0) return null
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Categorías</h3>
      <button
        type="button"
        onClick={() => onSelect(undefined)}
        className={`mb-1 block w-full rounded-md py-1.5 text-left text-sm ${
          !selectedCategoryId ? 'font-semibold text-blush-600' : 'text-ink-600 hover:text-blush-600'
        }`}
      >
        Todas las categorías
      </button>
      {categories.map((cat) => (
        <CategoryNode key={cat.id} category={cat} selectedCategoryId={selectedCategoryId} onSelect={onSelect} depth={0} />
      ))}
    </div>
  )
}
