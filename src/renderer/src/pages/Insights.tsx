import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { InsightItem, InsightsResult } from '@shared/insights'
import type { StartScanResult } from '@shared/scan'
import { useScan } from '../hooks/ScanContext'
import { useDeleteFlow } from '../hooks/useDeleteFlow'
import { CleanupDialog } from '../components/CleanupDialog'
import { BoxIcon, BroomIcon, CodeIcon, DownloadIcon } from '../components/Icons'
import { formatAge, formatBytes } from '../lib/format'

export function Insights() {
  const { t } = useTranslation()
  const { scan } = useScan()
  if (!scan) {
    return (
      <section className="mx-auto max-w-3xl space-y-3">
        <p className="text-muted">{t('scan.none')}</p>
        <Link to="/" className="text-accent underline">{t('scan.back')}</Link>
      </section>
    )
  }
  return <InsightsContent key={scan.scanId} scan={scan} />
}

function InsightsContent({ scan }: { scan: StartScanResult }) {
  const { t, i18n } = useTranslation()
  const { running, revision } = useScan()
  const [data, setData] = useState<InsightsResult | null>(null)
  const [failed, setFailed] = useState(false)
  const [now] = useState(() => Date.now())
  const [cleanOpen, setCleanOpen] = useState(false)
  const locale = i18n.language
  const flow = useDeleteFlow(scan.scanId)

  useEffect(() => {
    if (running) return
    let active = true
    void window.api.getInsights({ scanId: scan.scanId }).then(
      (result) => { if (active) { setData(result); setFailed(false) } },
      () => { if (active) setFailed(true) }
    )
    return () => { active = false }
  }, [scan.scanId, running, revision])

  if (running) return <p className="text-muted" data-testid="insights-waiting">{t('insights.waiting')}</p>
  if (failed) return <p className="text-danger">{t('insights.error')}</p>
  if (!data) return <p className="text-muted">{t('explorer.loading')}</p>

  const safeCaches = data.caches.filter((c) => c.risk === 'safe' && c.size > 0)
  const safeTotal = safeCaches.reduce((n, c) => n + c.size, 0)
  const reclaimable = data.cachesTotal + data.devFoldersTotal + data.downloads.oldTotalSize

  const itemRow = (item: InsightItem, extra?: ReactNode): ReactNode => (
    <li key={item.path} className="flex items-center gap-3 py-1.5 text-sm" data-testid="insight-row">
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium" title={item.path}>{item.name}</div>
        <div className="truncate text-xs text-muted" title={item.path}>{item.path}</div>
      </div>
      {extra}
      <span className="w-20 shrink-0 text-right tabular-nums">{formatBytes(item.size, locale)}</span>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => void window.api.revealItem({ scanId: scan.scanId, path: item.path })}
      >
        {t('menu.reveal')}
      </button>
      <button
        type="button"
        data-testid="insight-trash"
        className="btn btn-sm btn-ghost-danger"
        onClick={() => flow.request({ name: item.name, path: item.path, size: item.size, items: item.items, kind: item.kind }, false)}
      >
        {t('menu.trash')}
      </button>
    </li>
  )

  const section = (id: string, title: string, subtitle: string, total: number | null, items: InsightItem[], render: (i: InsightItem) => ReactNode): ReactNode => (
    <section key={id} className="card p-4" data-testid={`insights-${id}`}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">{title}</h3>
          <p className="text-xs text-muted">{subtitle}</p>
        </div>
        {total !== null && <span className="tabular-nums text-sm font-medium">{formatBytes(total, locale)}</span>}
      </div>
      {items.length === 0
        ? <p className="text-sm text-muted">{t('insights.nothing')}</p>
        : <ul className="divide-y divide-line">{items.map(render)}</ul>}
    </section>
  )

  return (
    <section className="mx-auto w-full max-w-5xl space-y-5" data-testid="insights-page">
      <div className="card overflow-hidden bg-gradient-to-br from-accent-soft via-panel to-panel p-7">
        <h2 className="text-sm font-medium uppercase tracking-wide text-muted">{t('insights.title')}</h2>
        <p className="mt-1 text-5xl font-semibold tracking-tight tabular-nums">{formatBytes(reclaimable, locale)}</p>
        <p className="mt-1 text-sm text-muted" data-testid="insights-reclaimable">
          {t('insights.reclaimable', { size: formatBytes(reclaimable, locale) })}
        </p>
        {safeCaches.length > 0 && (
          <button type="button" className="btn btn-primary mt-4" onClick={() => setCleanOpen(true)} data-testid="cleanup-open">
            <BroomIcon /> {t('cleanup.button', { size: formatBytes(safeTotal, locale) })}
          </button>
        )}
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            { icon: <BroomIcon />, label: t('insights.caches.title'), value: data.cachesTotal },
            { icon: <CodeIcon />, label: t('insights.dev.title'), value: data.devFoldersTotal },
            { icon: <DownloadIcon />, label: t('insights.downloads.title'), value: data.downloads.oldTotalSize }
          ].map((tile) => (
            <div key={tile.label} className="flex items-center gap-3 rounded-xl border border-line bg-panel/80 px-4 py-3 backdrop-blur">
              <span className="grid size-9 place-items-center rounded-lg bg-accent-soft text-accent">{tile.icon}</span>
              <div className="min-w-0">
                <p className="truncate text-xs text-muted">{tile.label}</p>
                <p className="font-semibold tabular-nums">{formatBytes(tile.value, locale)}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <section className="card p-4" data-testid="insights-caches">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold"><span className="text-accent"><BoxIcon /></span>{t('insights.caches.title')}</h3>
            <p className="text-xs text-muted">{t('insights.caches.subtitle')}</p>
          </div>
          <span className="tabular-nums text-sm font-medium">{formatBytes(data.cachesTotal, locale)}</span>
        </div>
        {data.caches.length === 0 && <p className="text-sm text-muted">{t('insights.nothing')}</p>}
        <div className="space-y-3">
          {data.caches.map((cache) => (
            <div key={cache.id} data-testid="cache-group">
              <div className="flex items-baseline justify-between gap-3">
                <div>
                  <span className="text-sm font-medium">{t(`insights.caches.${cache.id}.name`, { defaultValue: cache.id })}</span>
                  <span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] uppercase ${cache.risk === 'safe' ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}`}>
                    {t(`insights.risk.${cache.risk}`)}
                  </span>
                  <p className="text-xs text-muted">{t(`insights.caches.${cache.id}.desc`, { defaultValue: '' })}</p>
                </div>
                <span className="tabular-nums text-sm">{formatBytes(cache.size, locale)}</span>
              </div>
              <ul className="divide-y divide-line">{cache.items.map((i) => itemRow(i))}</ul>
            </div>
          ))}
        </div>
      </section>

      {section('files', t('insights.files.title'), t('insights.files.subtitle'), null, data.biggestFiles,
        (i) => itemRow(i, i.mtimeMs ? <span className="w-24 shrink-0 text-right text-xs text-muted">{formatAge(i.mtimeMs, now, locale)}</span> : null))}
      {section('forgotten', t('insights.forgotten.title'), t('insights.forgotten.subtitle', { size: formatBytes(data.forgotten.minBytes, locale), days: data.forgotten.thresholdDays }),
        data.forgotten.total, data.forgotten.files,
        (i) => itemRow(i, i.mtimeMs ? <span className="w-24 shrink-0 text-right text-xs text-muted">{formatAge(i.mtimeMs, now, locale)}</span> : null))}
      {section('folders', t('insights.folders.title'), t('insights.folders.subtitle'), null, data.heaviestFolders, (i) => itemRow(i))}
      {section('dev', t('insights.dev.title'), t('insights.dev.subtitle'), data.devFoldersTotal, data.devFolders, (i) => itemRow(i))}
      {section('downloads', t('insights.downloads.title'), t('insights.downloads.subtitle', { days: data.downloads.thresholdDays }),
        data.downloads.oldTotalSize, data.downloads.oldFiles,
        (i) => itemRow(i, i.mtimeMs ? <span className="w-24 shrink-0 text-right text-xs text-muted">{formatAge(i.mtimeMs, now, locale)}</span> : null))}
      {flow.dialog}
      {cleanOpen && <CleanupDialog scanId={scan.scanId} caches={safeCaches} onClose={() => setCleanOpen(false)} />}
    </section>
  )
}
