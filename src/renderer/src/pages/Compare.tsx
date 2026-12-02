import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { ChangeEntry, CompareResult, SnapshotMeta } from '@shared/snapshots'
import type { StartScanResult } from '@shared/scan'
import { FolderIcon, TrashIcon } from '../components/Icons'
import { useScan } from '../hooks/ScanContext'
import { useDeleteFlow } from '../hooks/useDeleteFlow'
import { formatBytes } from '../lib/format'

type Filter = 'all' | 'grew' | 'shrunk'

const STATUS_STYLE: Record<ChangeEntry['status'], string> = {
  new: 'bg-accent-soft text-accent',
  grown: 'bg-warn-soft text-warn',
  shrunk: 'bg-ok-soft text-ok',
  removed: 'bg-ok-soft text-ok'
}

export function Compare() {
  const { t } = useTranslation()
  const { scan } = useScan()
  if (!scan) {
    return (
      <section className="mx-auto max-w-3xl space-y-3">
        <p className="text-muted">{t('scan.none')}</p>
        <Link to="/" className="btn">{t('scan.back')}</Link>
      </section>
    )
  }
  return <CompareContent key={scan.scanId} scan={scan} />
}

function signed(bytes: number, locale: string): string {
  return `${bytes > 0 ? '+' : bytes < 0 ? '−' : ''}${formatBytes(Math.abs(bytes), locale)}`
}

function CompareContent({ scan }: { scan: StartScanResult }) {
  const { t, i18n } = useTranslation()
  const { running, revision } = useScan()
  const locale = i18n.language
  const [snapshots, setSnapshots] = useState<SnapshotMeta[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [result, setResult] = useState<CompareResult | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const flow = useDeleteFlow(scan.scanId)

  useEffect(() => {
    if (running) return
    let active = true
    void window.api.listSnapshots({ scanId: scan.scanId }).then(
      (list) => { if (active) { setSnapshots(list); setSelectedId((current) => current ?? list[0]?.id ?? null) } },
      () => { if (active) setFailed(true) }
    )
    return () => { active = false }
  }, [scan.scanId, running])

  useEffect(() => {
    if (running || !selectedId) return
    let active = true
    void window.api.compareWithSnapshot({ scanId: scan.scanId, snapshotId: selectedId }).then(
      (r) => { if (active) { setResult(r); setFailed(false) } },
      () => { if (active) setFailed(true) }
    )
    return () => { active = false }
  }, [scan.scanId, selectedId, running, revision])

  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })

  if (running) return <p className="text-muted">{t('insights.waiting')}</p>
  if (failed) return <p role="alert" className="text-danger">{t('compare.error')}</p>
  if (!snapshots) return <p className="text-muted">{t('explorer.loading')}</p>

  if (snapshots.length === 0) {
    return (
      <section className="mx-auto w-full max-w-3xl space-y-3" data-testid="compare-empty">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('compare.title')}</h2>
        <div className="card p-6 text-sm text-muted">{t('compare.empty', { path: scan.rootPath })}</div>
      </section>
    )
  }

  const changes = (result?.changes ?? []).filter((c) =>
    filter === 'all' ? true : filter === 'grew' ? c.delta > 0 : c.delta < 0
  )

  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-5" data-testid="compare-page">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('compare.title')}</h2>
        <p className="text-sm text-muted">{t('compare.subtitle', { path: scan.rootPath })}</p>
      </div>

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <label className="text-sm text-muted" htmlFor="snapshot-select">{t('compare.since')}</label>
        <select
          id="snapshot-select"
          className="rounded-lg border border-line bg-panel px-3 py-1.5 text-sm"
          value={selectedId ?? ''}
          onChange={(e) => { setResult(null); setSelectedId(e.target.value) }}
          data-testid="snapshot-select"
        >
          {snapshots.map((s) => (
            <option key={s.id} value={s.id}>{dateFormat.format(s.takenAt)} — {formatBytes(s.totalBytes, locale)}</option>
          ))}
        </select>
      </div>

      {!result && <p className="text-muted">{t('explorer.loading')}</p>}

      {result && (
        <>
          <div className="card flex flex-wrap items-center gap-x-10 gap-y-3 bg-gradient-to-br from-accent-soft to-panel p-6" data-testid="compare-summary">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">{t('compare.change')}</p>
              <p className={`text-4xl font-semibold tabular-nums ${result.totalDelta > 0 ? 'text-warn' : result.totalDelta < 0 ? 'text-ok' : ''}`}>
                {signed(result.totalDelta, locale)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">{t('compare.before')}</p>
              <p className="text-2xl font-semibold tabular-nums">{formatBytes(result.previous.totalBytes, locale)}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">{t('compare.now')}</p>
              <p className="text-2xl font-semibold tabular-nums">{formatBytes(result.currentTotal, locale)}</p>
            </div>
          </div>

          <div className="segmented self-start" role="group">
            {(['all', 'grew', 'shrunk'] as const).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} data-testid={`filter-${f}`}>
                {t(`compare.filters.${f}`)}
              </button>
            ))}
          </div>

          {changes.length === 0 ? (
            <p className="text-muted">{t('compare.nothing')}</p>
          ) : (
            <ul className="card divide-y divide-line px-3" data-testid="compare-list">
              {changes.map((c) => (
                <li key={c.path} className="flex items-center gap-3 py-3 text-sm" data-testid="compare-item">
                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_STYLE[c.status]}`}>{t(`compare.status.${c.status}`)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium" title={c.path}>{c.name}</p>
                    <p className="truncate text-xs text-muted" title={c.path}>{c.path}</p>
                  </div>
                  <div className="text-right">
                    <p className={`font-semibold tabular-nums ${c.delta > 0 ? 'text-warn' : 'text-ok'}`}>{signed(c.delta, locale)}</p>
                    <p className="text-xs tabular-nums text-muted">{formatBytes(c.before, locale)} → {formatBytes(c.after, locale)}</p>
                  </div>
                  {c.after > 0 && (
                    <div className="flex shrink-0 gap-1.5">
                      <button type="button" className="btn btn-sm px-2" title={t('menu.reveal')} aria-label={t('menu.reveal')}
                        onClick={() => void window.api.revealItem({ scanId: scan.scanId, path: c.path })}><FolderIcon /></button>
                      <button type="button" className="btn btn-sm btn-ghost-danger px-2" title={t('menu.trash')} aria-label={t('menu.trash')}
                        onClick={() => flow.request({ name: c.name, path: c.path, size: c.after, items: 0, kind: 'dir' }, false)}><TrashIcon /></button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {flow.dialog}
    </section>
  )
}
