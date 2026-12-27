import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { TreeEntry } from '@shared/scan'
import { formatBytes } from '../lib/format'
import { share, visibleRange, type TreeRow } from '../lib/tree'
import { ChevronIcon, FileIcon, FolderIcon, StackIcon } from './Icons'

const ROW_HEIGHT = 40
const INDENT = 18

interface TreeViewProps {
  rows: TreeRow[]
  /** Path of an item to select and scroll to as soon as it is loaded. */
  reveal?: string | undefined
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
  dir: 'bg-accent',
  file: 'bg-warn',
  small: 'bg-muted'
}

export function TreeView({ rows, reveal, onToggle, onExpand, onCollapse, onSelect, onContextMenu, onDelete }: TreeViewProps) {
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

  const revealed = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!reveal || revealed.current === reveal) return
    const index = rows.findIndex((r) => r.type === 'entry' && r.entry.kind !== 'small' && r.entry.path === reveal)
    if (index < 0) return
    const frame = requestAnimationFrame(() => {
      revealed.current = reveal
      moveTo(index)
    })
    return () => cancelAnimationFrame(frame)
  }, [reveal, rows, moveTo])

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
      className="relative min-h-0 flex-1 overflow-auto card outline-none focus-visible:ring-2 focus-visible:ring-accent"
      data-testid="tree"
    >
      <div style={{ height: rows.length * ROW_HEIGHT + 8, position: 'relative', top: 4 }}>
        {rows.slice(range.start, range.end).map((row, offset) => {
          const index = range.start + offset
          const style = { position: 'absolute' as const, top: index * ROW_HEIGHT, height: ROW_HEIGHT - 4, left: 0, right: 0, paddingLeft: 8 + row.depth * INDENT }
          const selected = index === activeIndex

          if (row.type === 'loading') {
            return (
              <div key={row.key} style={style} className="flex items-center text-sm text-muted">
                {t('explorer.loading')}
              </div>
            )
          }
          if (row.type === 'more') {
            return (
              <div key={row.key} style={style} className="flex items-center text-sm italic text-muted">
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
              className={`mx-1.5 flex cursor-default items-center gap-3 rounded-lg pr-3 text-sm transition-colors ${
                selected ? 'bg-accent-soft' : 'hover:bg-panel2'
              }`}
              title={entry.path}
              data-testid="tree-row"
            >
              <span className={`grid w-4 shrink-0 place-items-center text-muted transition-transform ${row.expanded ? 'rotate-90' : ''}`} aria-hidden="true">
                {expandable ? <ChevronIcon /> : null}
              </span>
              <span className={`shrink-0 ${entry.kind === 'dir' ? 'text-accent' : 'text-muted'}`} aria-hidden="true">
                {entry.kind === 'dir' ? <FolderIcon /> : entry.kind === 'file' ? <FileIcon /> : <StackIcon />}
              </span>
              <span data-testid="row-name" className={`min-w-0 flex-1 truncate ${entry.kind === 'small' ? 'italic text-muted' : entry.kind === 'dir' ? 'font-medium' : ''}`}>{label}</span>
              <span className="hidden w-24 shrink-0 text-right text-xs text-muted sm:block">
                {t('explorer.items', { count: entry.items })}
              </span>
              <span className="h-1.5 w-28 shrink-0 overflow-hidden rounded-full bg-panel2" aria-hidden="true">
                <span className={`block h-full rounded-full ${BAR_COLOR[entry.kind]}`} style={{ width: `${percent}%` }} />
              </span>
              <span className="w-14 shrink-0 text-right text-xs text-muted">{pct.format(percent)} %</span>
              <span className="w-24 shrink-0 text-right font-medium tabular-nums">{formatBytes(entry.size, i18n.language)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
