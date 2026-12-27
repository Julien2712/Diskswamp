import type { TreemapNode, TreemapResult } from '@shared/scan'
import { squarify, type Rect } from './treemap'

export interface NestedCell extends Rect {
  /** What the cell shows; null for the leftover area of entries too small to draw. */
  node: TreemapNode | null
  size: number
  depth: number
  /** Colour group: one per branch, or null for a folder that merely wraps another one. */
  branch: number | null
  /** True when the folder's contents are drawn inside, below a title strip. */
  open: boolean
  /** Folder to zoom into when the cell is clicked. */
  target: TreemapNode | null
}

export const HEADER = 20
const PAD = 3
const MIN_OPEN_W = 46
const MIN_OPEN_H = HEADER + 22
/** Below this area (px²) a cell cannot be seen or clicked: skip it. */
const MIN_AREA = 9

/** A folder this full of a single sub-folder only wraps it: its colour is decided further down. */
const WRAPPER_SHARE = 0.85

function isWrapper(node: TreemapNode): boolean {
  const first = node.children?.[0]
  return first !== undefined && first.kind === 'dir' && first.children !== undefined && first.size >= node.size * WRAPPER_SHARE
}

/** Lays out several levels at once. Parents come before their contents, i.e. in paint order. */
export function layoutNested(data: TreemapResult, rect: Rect): NestedCell[] {
  const cells: NestedCell[] = []
  let nextBranch = 0
  const place = (children: TreemapNode[], total: number, area: Rect, depth: number, branch: number | null, parent: TreemapNode | null): void => {
    const items: { item: TreemapNode | null; size: number }[] = children.map((c) => ({ item: c, size: c.size }))
    const rest = total - children.reduce((n, c) => n + c.size, 0)
    if (rest > 0) items.push({ item: null, size: rest })
    squarify(items, area).forEach((p) => {
      if (p.w * p.h < MIN_AREA) return
      const node = p.item
      const isDir = node?.kind === 'dir'
      const open = isDir && node.children !== undefined && p.w >= MIN_OPEN_W && p.h >= MIN_OPEN_H
      // The last wrapped folder stays neutral too, so its contents are what gets coloured.
      // Games > steamapps > common: each game gets its colour, not the whole Games folder.
      const wrapped = parent !== null && node === parent.children?.[0] && isWrapper(parent)
      const own = branch ?? (open && (wrapped || isWrapper(node)) ? null : nextBranch++)
      const target = isDir && node.hasChildren ? node : parent
      cells.push({ x: p.x, y: p.y, w: p.w, h: p.h, node, size: p.size, depth, branch: own, open, target })
      if (open) {
        const inner = { x: p.x + PAD, y: p.y + HEADER, w: p.w - PAD * 2, h: p.h - HEADER - PAD }
        place(node.children ?? [], node.size, inner, depth + 1, own, node)
      }
    })
  }
  place(data.children, data.nodeSize, rect, 0, null, null)
  return cells
}

/** Deepest cell under a point. */
export function hitNested(cells: NestedCell[], x: number, y: number): NestedCell | null {
  for (let i = cells.length - 1; i >= 0; i--) {
    const c = cells[i] as NestedCell
    if (x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h) return c
  }
  return null
}
