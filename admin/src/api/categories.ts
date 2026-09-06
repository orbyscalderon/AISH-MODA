import { apiRequest } from './client';
import type {
  Category,
  CategoryCreatePayload,
  CategoryRow,
  CategoryUpdatePayload,
  FlatCategory,
} from '@/types';

export function fetchCategories(): Promise<Category[]> {
  return apiRequest<Category[]>('/categories');
}

/** Flattens the category tree into a depth-annotated list, suitable for a <select>. */
export function flattenCategories(tree: Category[]): FlatCategory[] {
  const out: FlatCategory[] = [];
  const walk = (nodes: Category[], depth: number) => {
    for (const node of nodes) {
      out.push({ id: node.id, name: node.name, depth });
      if (node.children?.length) walk(node.children, depth + 1);
    }
  };
  walk(tree, 0);
  return out;
}

/**
 * GET /admin/categories — unlike the public endpoint, this returns every category
 * flat-and-nested (each node appears once at the top level, and also carries its own
 * nested children). Use this for the admin category management view.
 */
export function fetchAdminCategories(): Promise<Category[]> {
  return apiRequest<Category[]>('/admin/categories');
}

export function createCategory(payload: CategoryCreatePayload): Promise<Category> {
  return apiRequest<Category>('/admin/categories', {
    method: 'POST',
    body: payload,
  });
}

export function updateCategory(
  categoryId: string,
  patch: CategoryUpdatePayload,
): Promise<Category> {
  return apiRequest<Category>(`/admin/categories/${categoryId}`, {
    method: 'PATCH',
    body: patch,
  });
}

export function deleteCategory(categoryId: string): Promise<void> {
  return apiRequest<void>(`/admin/categories/${categoryId}`, {
    method: 'DELETE',
  });
}

/**
 * Builds an ordered, depth-annotated row list from the admin endpoint's flat-and-nested
 * response, for table display (parents before their children). Since every node already
 * appears at the top level of `flat`, we walk down from the roots only to avoid duplicates.
 */
export function buildCategoryRows(flat: Category[]): CategoryRow[] {
  const roots = flat.filter((c) => c.parent_id === null);
  const out: CategoryRow[] = [];
  const walk = (nodes: Category[], depth: number) => {
    for (const node of nodes) {
      out.push({ id: node.id, name: node.name, slug: node.slug, parent_id: node.parent_id, depth });
      if (node.children?.length) walk(node.children, depth + 1);
    }
  };
  walk(roots, 0);
  return out;
}

/** All ids in the subtree rooted at `id` (inclusive) — used to keep a reparent picker acyclic. */
export function descendantIds(flat: Category[], id: string): Set<string> {
  const byParent = new Map<string | null, Category[]>();
  for (const c of flat) {
    const list = byParent.get(c.parent_id) ?? [];
    list.push(c);
    byParent.set(c.parent_id, list);
  }
  const out = new Set<string>([id]);
  const walk = (parentId: string) => {
    for (const child of byParent.get(parentId) ?? []) {
      if (!out.has(child.id)) {
        out.add(child.id);
        walk(child.id);
      }
    }
  };
  walk(id);
  return out;
}
