import type { Category } from '../types'

export function findCategoryBySlug(categories: Category[], slug: string): Category | undefined {
  for (const cat of categories) {
    if (cat.slug === slug) return cat
    if (cat.children?.length) {
      const found = findCategoryBySlug(cat.children, slug)
      if (found) return found
    }
  }
  return undefined
}

export function findCategoryById(categories: Category[], id: string): Category | undefined {
  for (const cat of categories) {
    if (cat.id === id) return cat
    if (cat.children?.length) {
      const found = findCategoryById(cat.children, id)
      if (found) return found
    }
  }
  return undefined
}
