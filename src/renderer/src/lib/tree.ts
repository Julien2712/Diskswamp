import type { ChildrenResult, TreeEntry } from '@shared/scan'

/** One visible line of the explorer. */
export type TreeRow =
  | { type: 'entry'; key: string; entry: TreeEntry; depth: number; parentSize: number; expanded: boolean }
  | { type: 'loading'; key: string; depth: number }
  | { type: 'more'; key: string; depth: number; count: number }

export interface TreeState {
  children: ReadonlyMap<number, ChildrenResult>
  expanded: ReadonlySet<number>
}

function entryKey(parentId: number, entry: TreeEntry, index: number): string {
  if (entry.kind === 'dir') return `d${entry.nodeId ?? index}`
  return `${entry.kind === 'small' ? 's' : 'f'}${parentId}:${entry.name}:${index}`
}

/**
 * Flattens the loaded part of the tree into visible rows, depth first.
 * Folders that are expanded but not loaded yet show a loading row.
 */
export function flattenTree(rootId: number, state: TreeState): TreeRow[] {
  const rows: TreeRow[] = []
  const walk = (nodeId: number, depth: number): void => {
    const result = state.children.get(nodeId)
    if (!result) {
      rows.push({ type: 'loading', key: `l${nodeId}`, depth })
      return
    }
    result.entries.forEach((entry, index) => {
      const expanded = entry.kind === 'dir' && entry.nodeId !== null && state.expanded.has(entry.nodeId)
      rows.push({
        type: 'entry', key: entryKey(nodeId, entry, index), entry, depth, parentSize: result.nodeSize, expanded
      })
      if (expanded && entry.nodeId !== null) walk(entry.nodeId, depth + 1)
    })
    const hidden = result.totalEntries - result.entries.length
    if (hidden > 0) rows.push({ type: 'more', key: `m${nodeId}`, depth, count: hidden })
  }
  walk(rootId, 0)
  return rows
}

export interface VisibleRange {
  start: number
  end: number
}

/** Rows to render for a scroll position (end is exclusive). */
export function visibleRange(
  scrollTop: number, viewportHeight: number, rowHeight: number, total: number, overscan = 8
): VisibleRange {
  if (total <= 0 || rowHeight <= 0) return { start: 0, end: 0 }
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight)
  const last = Math.ceil((Math.max(0, scrollTop) + Math.max(0, viewportHeight)) / rowHeight)
  return { start: Math.max(0, first - overscan), end: Math.min(total, last + overscan) }
}

/** Size share in percent (0-100) of `size` within `total`. */
export function share(size: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(100, Math.max(0, (size / total) * 100))
}
