import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import type { SearchHit, SearchResult } from '@shared/scan'
import type { ExplorerTarget } from '../pages/Explorer'
import { useScan } from '../hooks/ScanContext'
import { formatBytes } from '../lib/format'
import { FileIcon, FolderIcon, SearchIcon } from './Icons'

export interface PaletteCommand {
  id: string
  label: string
  icon: ReactNode
  run: () => void
}

const DEBOUNCE_MS = 120

function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Ctrl+K: find any folder or big file of the scan by name, or jump to a page. */
export function CommandPalette({ commands, onClose }: { commands: PaletteCommand[]; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const { scan, running } = useScan()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ query: string; result: SearchResult } | null>(null)
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const text = query.trim()

  useEffect(() => {
    if (!scan || text.length < 2) return
    let cancelled = false
    const timer = setTimeout(() => {
      void window.api.searchScan({ scanId: scan.scanId, query: text, limit: 60 }).then(
        (result) => { if (!cancelled) setFound({ query: text, result }) },
        () => undefined
      )
    }, DEBOUNCE_MS)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [scan, text])

  const pages = useMemo(() => commands.filter((c) => plain(c.label).includes(plain(text))), [commands, text])
  // Keep the previous hits on screen while the next ones are on their way.
  const hits: SearchHit[] = text.length >= 2 ? (found?.result.hits ?? []) : []
  const count = pages.length + hits.length
  const index = Math.min(active, Math.max(0, count - 1))

  const openHit = (hit: SearchHit): void => {
    onClose()
    const target: ExplorerTarget = { nodeId: hit.openNodeId, path: hit.path }
    void navigate('/explorer', { state: target })
  }
  const run = (i: number): void => {
    const page = pages[i]
    if (page) { onClose(); page.run(); return }
    const hit = hits[i - pages.length]
    if (hit) openHit(hit)
  }
  const move = (to: number): void => {
    if (count === 0) return
    const next = (to + count) % count
    setActive(next)
    listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: 'nearest' })
  }
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowDown') move(index + 1)
    else if (e.key === 'ArrowUp') move(index - 1)
    else if (e.key === 'Enter') run(index)
    else if (e.key === 'Escape') onClose()
    else return
    e.preventDefault()
  }

  const row = (i: number, icon: ReactNode, body: ReactNode, testId: string, key: string): ReactNode => (
    <button
      key={key} type="button" role="option" aria-selected={i === index} data-index={i} data-testid={testId} tabIndex={-1}
      onMouseMove={() => setActive(i)} onClick={() => run(i)}
      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${i === index ? 'bg-accent-soft' : ''}`}
    >
      <span className={i === index ? 'text-accent' : 'text-muted'}>{icon}</span>
      {body}
    </button>
  )
  const heading = (label: string): ReactNode => <p className="px-3 pb-1 pt-2 text-xs font-medium text-muted">{label}</p>

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black/45 p-4 pt-[12vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label={t('search.title')} className="pop-enter flex max-h-[64vh] w-full max-w-2xl flex-col self-start overflow-hidden rounded-2xl border border-line bg-panel shadow-pop" data-testid="palette">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <span className="text-muted"><SearchIcon /></span>
          <input
            autoFocus value={query} onChange={(e) => { setQuery(e.target.value); setActive(0) }} onKeyDown={onKeyDown}
            placeholder={scan ? t('search.placeholder') : t('search.placeholderNoScan')} aria-label={t('search.title')}
            className="w-full bg-transparent py-4 text-base outline-none placeholder:text-muted" style={{ outline: 'none' }} data-testid="palette-input"
          />
        </div>
        <div ref={listRef} role="listbox" aria-label={t('search.title')} className="min-h-0 flex-1 overflow-y-auto p-2">
          {pages.length > 0 && heading(t('search.pages'))}
          {pages.map((c, i) => row(i, c.icon, <span className="font-medium">{c.label}</span>, 'palette-command', c.id))}
          {hits.length > 0 && heading(t('search.results', { count: found?.result.total ?? 0 }))}
          {hits.map((hit, i) => row(pages.length + i, hit.kind === 'dir' ? <FolderIcon /> : <FileIcon />, (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{hit.name}</span>
                <span className="block truncate text-xs text-muted" title={hit.path}>{hit.path}</span>
              </span>
              <span className="shrink-0 font-medium tabular-nums">{formatBytes(hit.size, i18n.language)}</span>
            </>
          ), 'palette-hit', hit.path))}
          {text.length >= 2 && count === 0 && (!scan || found?.query === text) && (
            <p className="px-3 py-6 text-center text-sm text-muted">{t(scan ? 'search.nothing' : 'search.needScan')}</p>
          )}
        </div>
        {scan && <p className="border-t border-line px-4 py-2 text-xs text-muted">{running ? t('search.partial') : t('search.scope')}</p>}
      </div>
    </div>
  )
}
