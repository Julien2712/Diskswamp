import { describe, expect, it } from 'vitest'
import { hitTest, squarify, type Placed } from '../src/renderer/src/lib/treemap'

const rect = { x: 0, y: 0, w: 600, h: 400 }
const items = [60, 30, 20, 20, 10, 5, 5, 2, 1].map((size, i) => ({ item: `i${i}`, size }))

function overlap(a: Placed<string>, b: Placed<string>): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 1e-6 && h > 1e-6 ? w * h : 0
}

describe('squarify', () => {
  const placed = squarify(items, rect)

  it('places every item and covers the whole rectangle', () => {
    expect(placed).toHaveLength(items.length)
    const area = placed.reduce((sum, p) => sum + p.w * p.h, 0)
    expect(area).toBeCloseTo(rect.w * rect.h, 3)
  })

  it('gives each rectangle an area proportional to its size', () => {
    const total = items.reduce((s, i) => s + i.size, 0)
    for (const p of placed) expect((p.w * p.h) / (rect.w * rect.h)).toBeCloseTo(p.size / total, 6)
  })

  it('keeps everything inside the rectangle without overlaps', () => {
    for (const p of placed) {
      expect(p.x).toBeGreaterThanOrEqual(-1e-6)
      expect(p.y).toBeGreaterThanOrEqual(-1e-6)
      expect(p.x + p.w).toBeLessThanOrEqual(rect.w + 1e-6)
      expect(p.y + p.h).toBeLessThanOrEqual(rect.h + 1e-6)
    }
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) expect(overlap(placed[i] as Placed<string>, placed[j] as Placed<string>)).toBe(0)
    }
  })

  it('produces reasonably square cells (better than a plain slice)', () => {
    const ratio = (p: Placed<string>): number => Math.max(p.w / p.h, p.h / p.w)
    const biggest = placed.slice(0, 5)
    for (const p of biggest) expect(ratio(p)).toBeLessThan(4)
  })

  it('skips empty and invalid items and handles degenerate input', () => {
    expect(squarify([{ item: 'a', size: 0 }, { item: 'b', size: -3 }, { item: 'c', size: NaN }], rect)).toEqual([])
    expect(squarify(items, { x: 0, y: 0, w: 0, h: 100 })).toEqual([])
    expect(squarify([{ item: 'solo', size: 5 }], rect)).toEqual([{ x: 0, y: 0, w: 600, h: 400, item: 'solo', size: 5 }])
  })

  it('respects the origin of the rectangle', () => {
    const moved = squarify(items, { x: 100, y: 50, w: 600, h: 400 })
    expect(Math.min(...moved.map((p) => p.x))).toBeCloseTo(100)
    expect(Math.min(...moved.map((p) => p.y))).toBeCloseTo(50)
  })

  it('scales to thousands of items', () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({ item: `n${i}`, size: 5000 - i }))
    const result = squarify(many, rect)
    expect(result).toHaveLength(5000)
    expect(result.reduce((s, p) => s + p.w * p.h, 0)).toBeCloseTo(rect.w * rect.h, 2)
  })
})

describe('hitTest', () => {
  it('finds the rectangle under a point', () => {
    const placed = squarify(items, rect)
    const first = placed[0] as Placed<string>
    expect(hitTest(placed, first.x + first.w / 2, first.y + first.h / 2)?.item).toBe('i0')
    expect(hitTest(placed, -5, -5)).toBeNull()
  })
})
