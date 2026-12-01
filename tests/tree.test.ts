import { describe, expect, it } from 'vitest'
import type { ChildrenResult, TreeEntry } from '../src/shared/scan'
import { flattenTree, share, visibleRange } from '../src/renderer/src/lib/tree'

const dirEntry = (nodeId: number, name: string, size: number, hasChildren = true): TreeEntry => ({
  kind: 'dir', nodeId, name, path: `/r/${name}`, size, items: 1, mtimeMs: null, hasChildren
})
const fileEntry = (name: string, size: number): TreeEntry => ({
  kind: 'file', nodeId: null, name, path: `/r/${name}`, size, items: 1, mtimeMs: 1, hasChildren: false
})
const result = (entries: TreeEntry[], nodeSize: number, total = entries.length): ChildrenResult => ({
  entries, totalEntries: total, nodeSize
})

describe('flattenTree', () => {
  const root = result([dirEntry(1, 'a', 700), fileEntry('big.bin', 200), dirEntry(2, 'b', 100)], 1000)
  const a = result([fileEntry('x', 500), dirEntry(3, 'deep', 200)], 700)

  it('lists only the root level when nothing is expanded', () => {
    const rows = flattenTree(0, { children: new Map([[0, root]]), expanded: new Set() })
    expect(rows.map((r) => r.type === 'entry' && r.entry.name)).toEqual(['a', 'big.bin', 'b'])
    expect(rows.every((r) => r.depth === 0)).toBe(true)
  })

  it('inserts children of expanded folders right after them, with depth', () => {
    const rows = flattenTree(0, { children: new Map([[0, root], [1, a]]), expanded: new Set([1]) })
    expect(rows.map((r) => `${r.depth}:${r.type === 'entry' ? r.entry.name : r.type}`)).toEqual([
      '0:a', '1:x', '1:deep', '0:big.bin', '0:b'
    ])
    const first = rows[0]
    expect(first?.type === 'entry' && first.expanded).toBe(true)
    const x = rows[1]
    expect(x?.type === 'entry' && x.parentSize).toBe(700)
  })

  it('shows a loading row for an expanded folder that is not loaded yet', () => {
    const rows = flattenTree(0, { children: new Map([[0, root]]), expanded: new Set([2]) })
    expect(rows.map((r) => r.type)).toEqual(['entry', 'entry', 'entry', 'loading'])
    expect(rows[3]?.depth).toBe(1)
  })

  it('adds a "more" row when the folder has hidden entries', () => {
    const capped = result([fileEntry('only', 5)], 100, 40)
    const rows = flattenTree(0, { children: new Map([[0, capped]]), expanded: new Set() })
    expect(rows.at(-1)).toMatchObject({ type: 'more', count: 39 })
  })

  it('gives every row a unique key', () => {
    const dup = result([fileEntry('same', 1), fileEntry('same', 1)], 2)
    const keys = flattenTree(0, { children: new Map([[0, dup]]), expanded: new Set() }).map((r) => r.key)
    expect(new Set(keys).size).toBe(2)
  })
})

describe('visibleRange', () => {
  it('renders the viewport plus an overscan, clamped to the list', () => {
    expect(visibleRange(0, 320, 32, 1000, 5)).toEqual({ start: 0, end: 15 })
    expect(visibleRange(3200, 320, 32, 1000, 5)).toEqual({ start: 95, end: 115 })
    expect(visibleRange(31000, 320, 32, 1000, 5)).toEqual({ start: 963, end: 984 })
    // scrolled to the very bottom: last row index 999, viewport shows rows 990..999
    expect(visibleRange(1000 * 32 - 320, 320, 32, 1000, 5)).toEqual({ start: 985, end: 1000 })
  })

  it('handles empty lists', () => {
    expect(visibleRange(0, 300, 32, 0)).toEqual({ start: 0, end: 0 })
  })
})

describe('share', () => {
  it('computes a clamped percentage', () => {
    expect(share(25, 100)).toBe(25)
    expect(share(150, 100)).toBe(100)
    expect(share(5, 0)).toBe(0)
  })
})
