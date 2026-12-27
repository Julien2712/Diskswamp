import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { InsightItem, InsightsResult } from '@shared/insights'
import type { StartScanResult } from '@shared/scan'
import { useScan } from '../hooks/ScanContext'
import { useDeleteFlow } from '../hooks/useDeleteFlow'
import { CleanupDialog } from '../components/CleanupDialog'
import { ItemRow } from '../components/ItemRow'
import { BoxIcon, BroomIcon, ClockIcon, CodeIcon, DownloadIcon, FileIcon } from '../components/Icons'
import { formatBytes } from '../lib/format'

type Tab = 'caches' | 'files' | 'forgotten' | 'downloads' | 'dev' | 'folders'
const TABS: Tab[] = ['caches', 'files', 'forgotten', 'downloads', 'dev', 'folders']

const sum = (items: InsightItem[]): number => items.reduce((n, i) => n + i.size, 0)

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
  const [chosen, setChosen] = useState<Tab | null>(null)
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

  const lists: Record<Tab, { items: InsightItem[]; total: number; title: string; subtitle: string; icon: ReactNode }> = {
    caches: { items: data.caches.flatMap((c) => c.items), total: data.cachesTotal, title: t('insights.caches.title'), subtitle: t('insights.caches.subtitle'), icon: <BroomIcon /> },
    files: { items: data.biggestFiles, total: sum(data.biggestFiles), title: t('insights.files.title'), subtitle: t('insights.files.subtitle'), icon: <FileIcon /> },
    forgotten: {
      items: data.forgotten.files, total: data.forgotten.total, title: t('insights.forgotten.title'), icon: <ClockIcon />,
      subtitle: t('insights.forgotten.subtitle', { size: formatBytes(data.forgotten.minBytes, locale), days: data.forgotten.thresholdDays })
    },
    downloads: {
      items: data.downloads.oldFiles, total: data.downloads.oldTotalSize, title: t('insights.downloads.title'), icon: <DownloadIcon />,
      subtitle: t('insights.downloads.subtitle', { days: data.downloads.thresholdDays })
    },
    dev: { items: data.devFolders, total: data.devFoldersTotal, title: t('insights.dev.title'), subtitle: t('insights.dev.subtitle'), icon: <CodeIcon /> },
    folders: { items: data.heaviestFolders, total: sum(data.heaviestFolders), title: t('insights.folders.title'), subtitle: t('insights.folders.subtitle'), icon: <BoxIcon /> }
  }
  // Open on something useful: the first cleanable list that is not empty.
  const tab: Tab = chosen ?? TABS.find((id) => lists[id].items.length > 0) ?? 'files'
  const list = lists[tab]
  const max = Math.max(0, ...list.items.map((i) => i.size))

  const rows = (items: InsightItem[]): ReactNode => (
    <ul>
      {items.map((item) => (
        <ItemRow
          key={item.path} item={item} max={max} now={now}
          onReveal={() => void window.api.revealItem({ scanId: scan.scanId, path: item.path })}
          onTrash={() => flow.request({ name: item.name, path: item.path, size: item.size, items: item.items, kind: item.kind }, false)}
        />
      ))}
    </ul>
  )

  return (
    <section className="flex w-full flex-col gap-5" data-testid="insights-page">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('insights.title')}</h2>
          <p className="mt-1 text-sm text-muted" data-testid="insights-reclaimable">{t('insights.reclaimable', { size: formatBytes(reclaimable, locale) })}</p>
        </div>
        {safeCaches.length > 0 && (
          <button type="button" className="btn btn-primary" onClick={() => setCleanOpen(true)} data-testid="cleanup-open">
            <BroomIcon /> {t('cleanup.button', { size: formatBytes(safeTotal, locale) })}
          </button>
        )}
      </div>

      <div role="tablist" aria-label={t('insights.title')} className="grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-6">
        {TABS.map((id) => (
          <button
            key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setChosen(id)} data-testid={`insights-tab-${id}`}
            className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${tab === id ? 'border-accent bg-accent-soft' : 'border-line bg-panel hover:bg-panel2'}`}
          >
            <span className={`flex items-center gap-2 text-xs font-medium ${tab === id ? 'text-accent' : 'text-muted'}`}>
              {lists[id].icon}<span className="truncate">{lists[id].title}</span>
            </span>
            <span className="text-lg font-semibold tabular-nums">{formatBytes(lists[id].total, locale)}</span>
          </button>
        ))}
      </div>

      <div className="card p-3" role="tabpanel" data-testid={`insights-${tab}`}>
        <p className="px-3 pb-2 pt-1 text-sm text-muted">{list.subtitle}</p>
        {list.items.length === 0 && <p className="px-3 py-8 text-center text-sm text-muted">{t('insights.nothing')}</p>}
        {tab === 'caches'
          ? data.caches.map((cache) => (
            <div key={cache.id} className="border-t border-line py-2 first-of-type:border-0" data-testid="cache-group">
              <div className="flex items-baseline justify-between gap-3 px-3 py-1">
                <div>
                  <span className="font-semibold">{t(`insights.caches.${cache.id}.name`, { defaultValue: cache.id })}</span>
                  <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-medium ${cache.risk === 'safe' ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}`}>
                    {t(`insights.risk.${cache.risk}`)}
                  </span>
                  <p className="text-xs text-muted">{t(`insights.caches.${cache.id}.desc`, { defaultValue: '' })}</p>
                </div>
              </div>
              {rows(cache.items)}
            </div>
          ))
          : rows(list.items)}
      </div>
      {flow.dialog}
      {cleanOpen && <CleanupDialog scanId={scan.scanId} caches={safeCaches} onClose={() => setCleanOpen(false)} />}
    </section>
  )
}
