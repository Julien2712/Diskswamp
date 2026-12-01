import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { TreeEntry } from '@shared/scan'
import { formatBytes } from '../lib/format'
import { share, visibleRange, type TreeRow } from '../lib/tree'

const ROW_HEIGHT = 32
const INDENT = 18

interface TreeViewProps {
  rows: TreeRow[]
  onToggle: (nodeId: number) => void
  onExpand: (nodeId: number) => void
  onCollapse: (nodeId: number) => void
  /** Called whenever the selection moves (null when it lands on a non-item row). */
  onSelect?: (entry: TreeEntry | null) => void
  onContextMenu?: (entry: TreeEntry, x: number, y: number) => void
  /** Delete key (trash) or Shift+Delete (permanent) on the selected item. */
  onDelete?: (entry: TreeEntry, permanent: boolean) => void
}

const BAR_COLOR: Record<TreeEntry['kind'], string> = {
  dir: 'bg-sky-500',
  file: 'bg-amber-500',
  small: 'bg-slate-400'
}

export function TreeView({ rows, onToggle, onExpand, onCollapse, onSelect, onContextMenu, onDelete }: TreeViewProps) {
  const { t, i18n } = useTranslation()
  const containerRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewport, setViewport] = useState(600)
  const [active, setActive] = useState(0)

  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    const measure = (): void => setViewport(el.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const activeIndex = Math.min(active, Math.max(0, rows.length - 1))
  const range = visibleRange(scrollTop, viewport, ROW_HEIGHT, rows.length)
  const pct = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 })

  const select = useCallback(
    (index: number) => {
      setActive(index)
      const row = rows[index]
      onSelect?.(row?.type === 'entry' ? row.entry : null)
    },
    [rows, onSelect]
  )

  const moveTo = useCallback(
    (index: number) => {
      const clamped = Math.min(Math.max(0, index), rows.length - 1)
      select(clamped)
      const el = containerRef.current
      if (!el) return
      const top = clamped * ROW_HEIGHT
      if (top < el.scrollTop) el.scrollTop = top
      else if (top + ROW_HEIGHT > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_HEIGHT - el.clientHeight
    },
    [rows.length, select]
  )

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const row = rows[activeIndex]
    switch (event.key) {
      case 'ArrowDown':
        moveTo(activeIndex + 1)
        break
      case 'ArrowUp':
        moveTo(activeIndex - 1)
        break
      case 'Home':
        moveTo(0)
        break
      case 'End':
        moveTo(rows.length - 1)
        break
      case 'ArrowRight':
        if (row?.type === 'entry' && row.entry.kind === 'dir' && row.entry.nodeId !== null) {
          if (!row.expanded && row.entry.hasChildren) onExpand(row.entry.nodeId)
          else moveTo(activeIndex + 1)
        }
        break
      case 'ArrowLeft':
        if (row?.type === 'entry' && row.expanded && row.entry.nodeId !== null) onCollapse(row.entry.nodeId)
        else if (row) {
          for (let i = activeIndex - 1; i >= 0; i--) {
            const candidate = rows[i]
            if (candidate && candidate.depth < row.depth) {
              moveTo(i)
              break
            }
          }
        }
        break
      case 'Delete':
        if (row?.type === 'entry' && row.entry.kind !== 'small') onDelete?.(row.entry, event.shiftKey)
        break
      case 'Enter':
      case ' ':
        if (row?.type === 'entry' && row.entry.kind === 'dir' && row.entry.nodeId !== null && row.entry.hasChildren) {
          onToggle(row.entry.nodeId)
        }
        break
      default:
        return
    }
    event.preventDefault()
  }

  return (
    <div
      ref={containerRef}
      role="tree"
      aria-label={t('explorer.treeLabel')}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className="relative min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-700 dark:bg-slate-800"
      data-testid="tree"
    >
      <div style={{ height: rows.length * ROW_HEIGHT, position: 'relative' }}>
        {rows.slice(range.start, range.end).map((row, offset) => {
          const index = range.start + offset
          const style = { position: 'absolute' as const, top: index * ROW_HEIGHT, height: ROW_HEIGHT, left: 0, right: 0, paddingLeft: 8 + row.depth * INDENT }
          const selected = index === activeIndex

          if (row.type === 'loading') {
            return (
              <div key={row.key} style={style} className="flex items-center text-sm text-slate-400">
                {t('explorer.loading')}
              </div>
            )
          }
          if (row.type === 'more') {
            return (
              <div key={row.key} style={style} className="flex items-center text-sm italic text-slate-400">
                {t('explorer.more', { count: row.count })}
              </div>
            )
          }

          const { entry } = row
          const isDir = entry.kind === 'dir' && entry.nodeId !== null
          const expandable = isDir && entry.hasChildren
          const percent = share(entry.size, row.parentSize)
          const label = entry.kind === 'small' ? t('explorer.smallFiles', { count: entry.items }) : entry.name
          return (
            <div
              key={row.key}
              role="treeitem"
              aria-level={row.depth + 1}
              aria-selected={selected}
              {...(expandable ? { 'aria-expanded': row.expanded } : {})}
              style={style}
              onContextMenu={(e) => {
                e.preventDefault()
                select(index)
                if (entry.kind !== 'small') onContextMenu?.(entry, e.clientX, e.clientY)
              }}
              onClick={() => {
                select(index)
                if (expandable && entry.nodeId !== null) onToggle(entry.nodeId)
              }}
              className={`flex cursor-default items-center gap-2 pr-3 text-sm ${
                selected ? 'bg-sky-50 dark:bg-slate-700' : 'hover:bg-slate-50 dark:hover:bg-slate-700/50'
              }`}
              title={entry.path}
              data-testid="tree-row"
            >
              <span className="w-4 shrink-0 text-center text-slate-400" aria-hidden="true">
                {expandable ? (row.expanded ? '▾' : '▸') : ''}
              </span>
              <span className={`min-w-0 flex-1 truncate ${entry.kind === 'small' ? 'italic text-slate-500' : ''}`}>{label}</span>
              <span className="hidden w-24 shrink-0 text-right text-xs text-slate-400 sm:block">
                {t('explorer.items', { count: entry.items })}
              </span>
              <span className="h-2 w-28 shrink-0 overflow-hidden rounded bg-slate-200 dark:bg-slate-700" aria-hidden="true">
                <span className={`block h-full ${BAR_COLOR[entry.kind]}`} style={{ width: `${percent}%` }} />
              </span>
              <span className="w-14 shrink-0 text-right text-xs text-slate-500">{pct.format(percent)} %</span>
              <span className="w-24 shrink-0 text-right tabular-nums">{formatBytes(entry.size, i18n.language)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
