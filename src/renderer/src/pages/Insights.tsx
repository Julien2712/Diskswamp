import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { InsightItem, InsightsResult } from '@shared/insights'
import type { StartScanResult } from '@shared/scan'
import { useScan } from '../hooks/ScanContext'
import { useDeleteFlow } from '../hooks/useDeleteFlow'
import { formatAge, formatBytes } from '../lib/format'

export function Insights() {
  const { t } = useTranslation()
  const { scan } = useScan()
  if (!scan) {
    return (
      <section className="mx-auto max-w-3xl space-y-3">
        <p className="text-slate-500">{t('scan.none')}</p>
        <Link to="/" className="text-sky-600 underline">{t('scan.back')}</Link>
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

  if (running) return <p className="text-slate-500" data-testid="insights-waiting">{t('insights.waiting')}</p>
  if (failed) return <p className="text-red-600">{t('insights.error')}</p>
  if (!data) return <p className="text-slate-500">{t('explorer.loading')}</p>

  const reclaimable = data.cachesTotal + data.devFoldersTotal + data.downloads.oldTotalSize

  const itemRow = (item: InsightItem, extra?: ReactNode): ReactNode => (
    <li key={item.path} className="flex items-center gap-3 py-1.5 text-sm" data-testid="insight-row">
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium" title={item.path}>{item.name}</div>
        <div className="truncate text-xs text-slate-500" title={item.path}>{item.path}</div>
      </div>
      {extra}
      <span className="w-20 shrink-0 text-right tabular-nums">{formatBytes(item.size, locale)}</span>
      <button
        type="button"
        className="rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
        onClick={() => void window.api.revealItem({ scanId: scan.scanId, path: item.path })}
      >
        {t('menu.reveal')}
      </button>
      <button
        type="button"
        data-testid="insight-trash"
        className="rounded border border-red-300 px-2 py-0.5 text-xs text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950"
        onClick={() => flow.request({ name: item.name, path: item.path, size: item.size, items: item.items, kind: item.kind }, false)}
      >
        {t('menu.trash')}
      </button>
    </li>
  )

  const section = (id: string, title: string, subtitle: string, total: number | null, items: InsightItem[], render: (i: InsightItem) => ReactNode): ReactNode => (
    <section key={id} className="rounded-lg border border-slate-200 p-4 dark:border-slate-700" data-testid={`insights-${id}`}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <div>
          <h3 className="font-semibold">{title}</h3>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        {total !== null && <span className="tabular-nums text-sm font-medium">{formatBytes(total, locale)}</span>}
      </div>
      {items.length === 0
        ? <p className="text-sm text-slate-500">{t('insights.nothing')}</p>
        : <ul className="divide-y divide-slate-100 dark:divide-slate-800">{items.map(render)}</ul>}
    </section>
  )

  return (
    <section className="mx-auto h-full w-full max-w-5xl space-y-4 overflow-y-auto pr-1" data-testid="insights-page">
      <div>
        <h2 className="text-xl font-semibold">{t('insights.title')}</h2>
        <p className="text-sm text-slate-500" data-testid="insights-reclaimable">
          {t('insights.reclaimable', { size: formatBytes(reclaimable, locale) })}
        </p>
      </div>

      <section className="rounded-lg border border-slate-200 p-4 dark:border-slate-700" data-testid="insights-caches">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <div>
            <h3 className="font-semibold">{t('insights.caches.title')}</h3>
            <p className="text-xs text-slate-500">{t('insights.caches.subtitle')}</p>
          </div>
          <span className="tabular-nums text-sm font-medium">{formatBytes(data.cachesTotal, locale)}</span>
        </div>
        {data.caches.length === 0 && <p className="text-sm text-slate-500">{t('insights.nothing')}</p>}
        <div className="space-y-3">
          {data.caches.map((cache) => (
            <div key={cache.id} data-testid="cache-group">
              <div className="flex items-baseline justify-between gap-3">
                <div>
                  <span className="text-sm font-medium">{t(`insights.caches.${cache.id}.name`, { defaultValue: cache.id })}</span>
                  <span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] uppercase ${cache.risk === 'safe' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'}`}>
                    {t(`insights.risk.${cache.risk}`)}
                  </span>
                  <p className="text-xs text-slate-500">{t(`insights.caches.${cache.id}.desc`, { defaultValue: '' })}</p>
                </div>
                <span className="tabular-nums text-sm">{formatBytes(cache.size, locale)}</span>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">{cache.items.map((i) => itemRow(i))}</ul>
            </div>
          ))}
        </div>
      </section>

      {section('files', t('insights.files.title'), t('insights.files.subtitle'), null, data.biggestFiles,
        (i) => itemRow(i, i.mtimeMs ? <span className="w-24 shrink-0 text-right text-xs text-slate-500">{formatAge(i.mtimeMs, now, locale)}</span> : null))}
      {section('folders', t('insights.folders.title'), t('insights.folders.subtitle'), null, data.heaviestFolders, (i) => itemRow(i))}
      {section('dev', t('insights.dev.title'), t('insights.dev.subtitle'), data.devFoldersTotal, data.devFolders, (i) => itemRow(i))}
      {section('downloads', t('insights.downloads.title'), t('insights.downloads.subtitle', { days: data.downloads.thresholdDays }),
        data.downloads.oldTotalSize, data.downloads.oldFiles,
        (i) => itemRow(i, i.mtimeMs ? <span className="w-24 shrink-0 text-right text-xs text-slate-500">{formatAge(i.mtimeMs, now, locale)}</span> : null))}
      {flow.dialog}
    </section>
  )
}
