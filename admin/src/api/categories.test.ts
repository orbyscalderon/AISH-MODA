import { describe, expect, it } from 'vitest';
import { buildCategoryRows, descendantIds, flattenCategories } from './categories';
import type { Category } from '@/types';

function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: '1',
    name: 'Root',
    slug: 'root',
    parent_id: null,
    children: [],
    ...overrides,
  };
}

describe('flattenCategories', () => {
  it('returns an empty array for an empty tree', () => {
    expect(flattenCategories([])).toEqual([]);
  });

  it('flattens a single-level tree with depth 0', () => {
    const tree = [makeCategory({ id: '1', name: 'A' }), makeCategory({ id: '2', name: 'B' })];
    expect(flattenCategories(tree)).toEqual([
      { id: '1', name: 'A', depth: 0 },
      { id: '2', name: 'B', depth: 0 },
    ]);
  });

  it('flattens nested categories with increasing depth, parent before children', () => {
    const tree = [
      makeCategory({
        id: '1',
        name: 'Ropa',
        children: [
          makeCategory({
            id: '2',
            name: 'Vestidos',
            parent_id: '1',
            children: [makeCategory({ id: '3', name: 'Vestidos largos', parent_id: '2' })],
          }),
        ],
      }),
    ];

    expect(flattenCategories(tree)).toEqual([
      { id: '1', name: 'Ropa', depth: 0 },
      { id: '2', name: 'Vestidos', depth: 1 },
      { id: '3', name: 'Vestidos largos', depth: 2 },
    ]);
  });
});

describe('buildCategoryRows', () => {
  it('only starts from root nodes (parent_id === null)', () => {
    const flat = [
      makeCategory({ id: '1', name: 'Root', parent_id: null }),
      makeCategory({ id: '2', name: 'Orphan', parent_id: 'missing' }),
    ];
    const rows = buildCategoryRows(flat);
    expect(rows).toEqual([{ id: '1', name: 'Root', slug: 'root', parent_id: null, depth: 0 }]);
  });

  it('walks children in depth order without duplicating nodes', () => {
    const child = makeCategory({ id: '2', name: 'Child', slug: 'child', parent_id: '1' });
    const root = makeCategory({ id: '1', name: 'Root', slug: 'root', parent_id: null, children: [child] });
    const rows = buildCategoryRows([root, child]);
    expect(rows).toEqual([
      { id: '1', name: 'Root', slug: 'root', parent_id: null, depth: 0 },
      { id: '2', name: 'Child', slug: 'child', parent_id: '1', depth: 1 },
    ]);
  });
});

describe('descendantIds', () => {
  it('always includes the id itself', () => {
    const flat = [makeCategory({ id: '1', parent_id: null })];
    expect(descendantIds(flat, '1')).toEqual(new Set(['1']));
  });

  it('includes all nested descendants', () => {
    const flat = [
      makeCategory({ id: '1', parent_id: null }),
      makeCategory({ id: '2', parent_id: '1' }),
      makeCategory({ id: '3', parent_id: '2' }),
      makeCategory({ id: '4', parent_id: null }), // unrelated sibling tree
    ];
    const result = descendantIds(flat, '1');
    expect(result).toEqual(new Set(['1', '2', '3']));
    expect(result.has('4')).toBe(false);
  });

  it('returns just the id when it has no children', () => {
    const flat = [makeCategory({ id: '1', parent_id: null }), makeCategory({ id: '2', parent_id: '1' })];
    expect(descendantIds(flat, '2')).toEqual(new Set(['2']));
  });
});
