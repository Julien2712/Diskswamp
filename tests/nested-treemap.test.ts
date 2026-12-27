import { describe, expect, it } from 'vitest'
import type { TreemapNode } from '../src/shared/scan'
import { formatBytes, isRealDate } from '../src/renderer/src/lib/format'
import { hitNested, layoutNested, type NestedCell } from '../src/renderer/src/lib/nested-treemap'

const node = (name: string, size: number, children?: TreemapNode[]): TreemapNode => ({
  kind: children ? 'dir' : 'file', nodeId: children ? size : null, name, path: `/${name}`, size, items: 1, mtimeMs: null,
  hasChildren: children !== undefined, ...(children ? { children } : {})
})
const data = { nodeSize: 100, children: [node('big', 60, [node('a', 40), node('inner', 20, [node('b', 20)])]), node('c', 30)] }
const rect = { x: 0, y: 0, w: 800, h: 500 }
const cells = layoutNested(data, rect)
const find = (name: string): NestedCell => cells.find((c) => c.node?.name === name) as NestedCell

describe('layoutNested', () => {
  it('draws contents inside their folder, after it', () => {
    const [big, a] = [find('big'), find('a')]
    expect(big.open).toBe(true)
    expect(cells.indexOf(a)).toBeGreaterThan(cells.indexOf(big))
    expect(a.x).toBeGreaterThanOrEqual(big.x)
    expect(a.y).toBeGreaterThan(big.y)
    expect(a.x + a.w).toBeLessThanOrEqual(big.x + big.w + 1e-6)
    expect(a.y + a.h).toBeLessThanOrEqual(big.y + big.h + 1e-6)
    expect(a.branch).toBe(big.branch)
    expect(find('c').branch).not.toBe(big.branch)
  })

  it('looks through folders that only wrap another one to give each game its colour', () => {
    const games = node('games', 100, [node('steamapps', 99, [node('g1', 50, [node('x', 50)]), node('g2', 49, [node('y', 49)])])])
    const wrapped = layoutNested({ nodeSize: 100, children: [games] }, rect)
    const branch = (name: string): number | null | undefined => wrapped.find((c) => c.node?.name === name)?.branch
    expect(branch('games')).toBeNull()
    expect(branch('g1')).not.toBe(branch('g2'))
    expect(branch('x')).toBe(branch('g1'))
  })

  it('shows what is not listed as a leftover cell', () => {
    expect(cells.filter((c) => c.node === null).map((c) => c.size)).toEqual([10])
  })

  it('finds the deepest cell, whose click target is the closest folder', () => {
    const b = find('b')
    const hit = hitNested(cells, b.x + b.w / 2, b.y + b.h / 2)
    expect(hit?.node?.name).toBe('b')
    expect(hit?.target?.name).toBe('inner')
    const c = find('c')
    expect(hitNested(cells, c.x + 5, c.y + 5)?.target).toBeNull()
    expect(hitNested(cells, -1, -1)).toBeNull()
  })
})

describe('format', () => {
  it('uses French units in French', () => {
    expect(formatBytes(1536 * 1024 * 1024, 'fr')).toBe('1,5\u00a0Go')
    expect(formatBytes(1536 * 1024 * 1024, 'en')).toBe('1.5\u00a0GB')
    expect(formatBytes(0, 'fr')).toBe('0\u00a0o')
  })
  it('ignores placeholder dates', () => {
    expect(isRealDate(0)).toBe(false)
    expect(isRealDate(Date.UTC(1980, 0, 1))).toBe(false)
    expect(isRealDate(Date.UTC(2020, 0, 1))).toBe(true)
  })
})
