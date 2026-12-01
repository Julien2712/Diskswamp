export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Placed<T> extends Rect {
  item: T
  size: number
}

/** Worst aspect ratio of a row of areas laid along a side of length `side` (Bruls et al.). */
function worstRatio(row: number[], side: number): number {
  let sum = 0
  let max = -Infinity
  let min = Infinity
  for (const a of row) {
    sum += a
    if (a > max) max = a
    if (a < min) min = a
  }
  const s2 = sum * sum
  const side2 = side * side
  return Math.max((side2 * max) / s2, s2 / (side2 * min))
}

/**
 * Squarified treemap: places items (sorted by size, largest first) in `rect` so each rectangle's
 * area is proportional to its size, with aspect ratios as close to 1 as possible.
 * Items with a non-positive size are skipped. The result covers `rect` exactly.
 */
export function squarify<T>(items: { item: T; size: number }[], rect: Rect): Placed<T>[] {
  const positive = items.filter((i) => i.size > 0 && Number.isFinite(i.size))
  const total = positive.reduce((sum, i) => sum + i.size, 0)
  if (total <= 0 || rect.w <= 0 || rect.h <= 0) return []

  const scale = (rect.w * rect.h) / total
  const placed: Placed<T>[] = []
  let { x, y, w, h } = rect
  let row: { item: T; size: number; area: number }[] = []

  const layoutRow = (): void => {
    if (row.length === 0) return
    const rowArea = row.reduce((sum, r) => sum + r.area, 0)
    if (w >= h) {
      // Column on the left, items stacked vertically.
      const colWidth = rowArea / h
      let cy = y
      for (const r of row) {
        const rh = r.area / colWidth
        placed.push({ x, y: cy, w: colWidth, h: rh, item: r.item, size: r.size })
        cy += rh
      }
      x += colWidth
      w -= colWidth
    } else {
      // Row on top, items side by side.
      const rowHeight = rowArea / w
      let cx = x
      for (const r of row) {
        const rw = r.area / rowHeight
        placed.push({ x: cx, y, w: rw, h: rowHeight, item: r.item, size: r.size })
        cx += rw
      }
      y += rowHeight
      h -= rowHeight
    }
    row = []
  }

  for (const entry of positive) {
    const candidate = { ...entry, area: entry.size * scale }
    const side = Math.min(w, h)
    const areas = row.map((r) => r.area)
    if (row.length === 0 || worstRatio([...areas, candidate.area], side) <= worstRatio(areas, side)) {
      row.push(candidate)
    } else {
      layoutRow()
      row.push(candidate)
    }
  }
  layoutRow()
  return placed
}

/** Topmost placed rectangle containing the point, if any. */
export function hitTest<T>(placed: Placed<T>[], px: number, py: number): Placed<T> | null {
  for (const p of placed) {
    if (px >= p.x && px < p.x + p.w && py >= p.y && py < p.y + p.h) return p
  }
  return null
}
