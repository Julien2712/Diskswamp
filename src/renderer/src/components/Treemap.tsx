import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ChildrenResult, TreeEntry } from '@shared/scan'
import { THEME_EVENT } from '../lib/theme'
import { fileColor, folderColor, isDarkTheme, smallColor } from '../lib/colors'
import { formatBytes } from '../lib/format'
import { hitTest, squarify, type Placed } from '../lib/treemap'

interface Cell {
  kind: TreeEntry['kind'] | 'others'
  entry: TreeEntry | null
  name: string
}

interface TreemapProps {
  data: ChildrenResult | null
  onOpen: (entry: TreeEntry) => void
  onContextMenu?: (entry: TreeEntry, x: number, y: number) => void
}

const GAP = 1.5

function toCells(data: ChildrenResult, othersLabel: string): { item: Cell; size: number }[] {
  const cells = data.entries.map((entry) => ({
    item: { kind: entry.kind, entry, name: entry.name } as Cell,
    size: entry.size
  }))
  const shown = data.entries.reduce((sum, e) => sum + e.size, 0)
  const rest = data.nodeSize - shown
  if (data.totalEntries > data.entries.length && rest > 0) {
    cells.push({ item: { kind: 'others', entry: null, name: othersLabel }, size: rest })
  }
  return cells
}

export function Treemap({ data, onOpen, onContextMenu }: TreemapProps) {
  const { t, i18n } = useTranslation()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [hover, setHover] = useState<{ cell: Placed<Cell>; x: number; y: number } | null>(null)

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = (): void => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const placed = useMemo(
    () => (data && size.w > 0 && size.h > 0
      ? squarify(toCells(data, t('explorer.others')), { x: 0, y: 0, w: size.w, h: size.h })
      : []),
    [data, size, t]
  )

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || size.w === 0) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, size.w, size.h)
    const dark = isDarkTheme()
    ctx.font = '600 12px system-ui, sans-serif'
    ctx.textBaseline = 'top'

    for (const cell of placed) {
      const x = cell.x + GAP / 2
      const y = cell.y + GAP / 2
      const w = cell.w - GAP
      const h = cell.h - GAP
      if (w < 1 || h < 1) continue
      const { kind, name } = cell.item
      ctx.fillStyle = kind === 'dir' ? folderColor(name, dark) : kind === 'file' ? fileColor(dark) : smallColor(dark)
      const isHover = hover?.cell === cell
      ctx.globalAlpha = isHover ? 1 : 0.92
      ctx.beginPath()
      ctx.roundRect(x, y, w, h, Math.min(6, w / 4, h / 4))
      ctx.fill()
      ctx.globalAlpha = 1
      if (isHover) {
        ctx.strokeStyle = dark ? '#fff' : '#0f172a'
        ctx.lineWidth = 2
        ctx.stroke()
      }
      if (w > 56 && h > 22) {
        ctx.save()
        ctx.beginPath()
        ctx.rect(x + 6, y, w - 12, h)
        ctx.clip()
        ctx.fillStyle = dark ? 'rgba(255,255,255,.92)' : 'rgba(15,23,42,.88)'
        const label = kind === 'small' ? t('explorer.smallFiles', { count: cell.item.entry?.items ?? 0 }) : name
        ctx.fillText(label, x + 8, y + 6)
        if (h > 40) {
          ctx.font = '400 11px system-ui, sans-serif'
          ctx.fillStyle = dark ? 'rgba(255,255,255,.7)' : 'rgba(15,23,42,.65)'
          ctx.fillText(formatBytes(cell.size, i18n.language), x + 8, y + 22)
          ctx.font = '600 12px system-ui, sans-serif'
        }
        ctx.restore()
      }
    }
  }, [placed, size, hover, t, i18n.language])

  useEffect(() => draw(), [draw])
  useEffect(() => {
    window.addEventListener(THEME_EVENT, draw)
    return () => window.removeEventListener(THEME_EVENT, draw)
  }, [draw])

  const locate = (event: React.MouseEvent): { cell: Placed<Cell>; x: number; y: number } | null => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return null
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const cell = hitTest(placed, x, y)
    return cell ? { cell, x, y } : null
  }

  const total = data?.nodeSize ?? 0
  const pct = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 })
  const hovered = hover?.cell.item
  const openable = hovered?.kind === 'dir' && hovered.entry?.hasChildren

  return (
    <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden rounded-lg" data-testid="treemap">
      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h, cursor: openable ? 'zoom-in' : 'default' }}
        role="img"
        aria-label={t('explorer.treemapLabel')}
        onMouseMove={(e) => setHover(locate(e))}
        onMouseLeave={() => setHover(null)}
        onContextMenu={(e) => {
          e.preventDefault()
          const entry = locate(e)?.cell.item.entry
          if (entry && entry.kind !== 'small') onContextMenu?.(entry, e.clientX, e.clientY)
        }}
        onClick={(e) => {
          const hit = locate(e)
          const entry = hit?.cell.item.entry
          if (entry && entry.kind === 'dir' && entry.hasChildren) onOpen(entry)
        }}
      />
      {hover && hovered && (
        <div
          className="pointer-events-none absolute z-10 max-w-xs rounded-md bg-fg px-3 py-2 text-xs text-bg shadow-pop"
          style={{ left: Math.min(hover.x + 14, Math.max(0, size.w - 240)), top: Math.min(hover.y + 14, Math.max(0, size.h - 70)) }}
          data-testid="treemap-tooltip"
        >
          <div className="truncate font-medium">
            {hovered.kind === 'small' ? t('explorer.smallFiles', { count: hovered.entry?.items ?? 0 }) : hovered.name}
          </div>
          <div className="mt-0.5 opacity-70">
            {formatBytes(hover.cell.size, i18n.language)} · {pct.format(total > 0 ? (hover.cell.size / total) * 100 : 0)} %
          </div>
          {hovered.entry && hovered.kind !== 'small' && (
            <div className="mt-0.5 truncate text-muted">{hovered.entry.path}</div>
          )}
        </div>
      )}
    </div>
  )
}
