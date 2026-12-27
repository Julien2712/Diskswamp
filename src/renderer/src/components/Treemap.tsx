import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TreeEntry, TreemapResult } from '@shared/scan'
import { THEME_EVENT } from '../lib/theme'
import { branchColor, isDarkTheme } from '../lib/colors'
import { formatBytes } from '../lib/format'
import { HEADER, hitNested, layoutNested, type NestedCell } from '../lib/nested-treemap'

interface TreemapProps {
  data: TreemapResult | null
  /** Changes with the folder shown, to replay the zoom animation. */
  viewKey: number
  onOpen: (nodeId: number) => void
  onUp: () => void
  onContextMenu?: (entry: TreeEntry, x: number, y: number) => void
}

const GAP = 1

/** Shortens a name to `width` pixels, keeping its start. */
function ellipsize(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  let low = 0
  let high = text.length
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (ctx.measureText(text.slice(0, middle) + '…').width <= width) low = middle
    else high = middle - 1
  }
  return low < 2 ? '' : text.slice(0, low).trimEnd() + '…'
}

export function Treemap({ data, viewKey, onOpen, onUp, onContextMenu }: TreemapProps) {
  const { t, i18n } = useTranslation()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [hover, setHover] = useState<{ cell: NestedCell; x: number; y: number } | null>(null)

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = (): void => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const cells = useMemo(
    () => (data && size.w > 0 && size.h > 0 ? layoutNested(data, { x: 0, y: 0, w: size.w, h: size.h }) : []),
    [data, size]
  )

  const nameOf = useCallback(
    (cell: NestedCell): string => {
      if (!cell.node) return t('explorer.others')
      return cell.node.kind === 'small' ? t('explorer.smallFiles', { count: cell.node.items }) : cell.node.name
    },
    [t]
  )

  // Drawn only when the data, size, theme or language change. The hover outline is a separate element.
  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || size.w === 0) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    const dark = isDarkTheme()
    const family = getComputedStyle(document.body).fontFamily
    const strong = dark ? 'rgba(255,255,255,.94)' : 'rgba(15,23,42,.92)'
    const soft = dark ? 'rgba(255,255,255,.72)' : 'rgba(15,23,42,.68)'
    ctx.textBaseline = 'middle'

    for (const cell of cells) {
      const x = cell.x + GAP / 2
      const y = cell.y + GAP / 2
      const w = cell.w - GAP
      const h = cell.h - GAP
      if (w < 1 || h < 1) continue
      ctx.fillStyle = branchColor(cell.branch, cell.depth, cell.node?.kind ?? 'small', dark)
      ctx.beginPath()
      ctx.roundRect(x, y, w, h, Math.min(cell.depth === 0 ? 8 : 4, w / 4, h / 4))
      ctx.fill()
      if (w < 44 || h < 16) continue

      const bytes = formatBytes(cell.size, i18n.language)
      const lineY = y + Math.min(HEADER, h) / 2
      ctx.font = `600 ${cell.depth === 0 ? 12.5 : 11.5}px ${family}`
      ctx.fillStyle = strong
      const label = ellipsize(ctx, nameOf(cell), w - 14)
      ctx.fillText(label, x + 7, lineY)
      if (cell.open) {
        // Size at the right end of the title strip, when both fit.
        const nameWidth = ctx.measureText(label).width
        ctx.font = `500 11px ${family}`
        const sizeWidth = ctx.measureText(bytes).width
        if (nameWidth + sizeWidth + 26 < w) {
          ctx.fillStyle = soft
          ctx.fillText(bytes, x + w - sizeWidth - 7, lineY)
        }
      } else if (h > 36) {
        ctx.font = `500 11px ${family}`
        ctx.fillStyle = soft
        if (ctx.measureText(bytes).width <= w - 10) ctx.fillText(bytes, x + 7, lineY + 15)
      }
    }
  }, [cells, size, nameOf, i18n.language])

  useEffect(() => draw(), [draw])
  useEffect(() => {
    window.addEventListener(THEME_EVENT, draw)
    return () => window.removeEventListener(THEME_EVENT, draw)
  }, [draw])

  const locate = (event: React.MouseEvent): { cell: NestedCell; x: number; y: number } | null => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return null
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const cell = hitNested(cells, x, y)
    return cell ? { cell, x, y } : null
  }

  const total = data?.nodeSize ?? 0
  const pct = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 })
  // A cell from a previous layout must not stay outlined after a zoom.
  const current = hover && cells.includes(hover.cell) ? hover : null

  return (
    <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden rounded-xl" data-testid="treemap">
      <div key={viewKey} className="map-enter absolute inset-0">
        <canvas
          ref={canvasRef}
          style={{ width: size.w, height: size.h, cursor: current?.cell.target ? 'zoom-in' : 'default' }}
          role="img"
          aria-label={t('explorer.treemapLabel')}
          onMouseMove={(e) => setHover(locate(e))}
          onMouseLeave={() => setHover(null)}
          onContextMenu={(e) => {
            e.preventDefault()
            const node = locate(e)?.cell.node
            if (node && node.kind !== 'small') onContextMenu?.(node, e.clientX, e.clientY)
          }}
          onClick={(e) => {
            const id = locate(e)?.cell.target?.nodeId
            if (id !== undefined && id !== null) onOpen(id)
          }}
          onAuxClick={(e) => { if (e.button === 3) onUp() }}
        />
      </div>
      {current && (
        <>
          <div
            className="pointer-events-none absolute rounded-md border-2 border-fg"
            style={{ left: current.cell.x, top: current.cell.y, width: current.cell.w, height: current.cell.h }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute z-10 w-max max-w-xs rounded-lg bg-fg px-3 py-2 text-xs text-bg shadow-pop"
            style={{ left: Math.max(0, Math.min(current.x + 14, size.w - 330)), top: Math.max(0, current.y + 90 > size.h ? current.y - 78 : current.y + 16) }}
            data-testid="treemap-tooltip"
          >
            <div className="truncate font-semibold">{nameOf(current.cell)}</div>
            <div className="mt-0.5 tabular-nums opacity-80">
              {formatBytes(current.cell.size, i18n.language)} · {pct.format(total > 0 ? (current.cell.size / total) * 100 : 0)} %
              {current.cell.node?.kind === 'dir' && ` · ${t('explorer.items', { count: current.cell.node.items })}`}
            </div>
            {current.cell.node && <div className="mt-0.5 break-all opacity-60">{current.cell.node.path}</div>}
          </div>
        </>
      )}
    </div>
  )
}
