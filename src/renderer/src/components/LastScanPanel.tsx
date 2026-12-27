import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { CategoriesResult } from '@shared/categories'
import type { InsightsResult } from '@shared/insights'
import type { ScanSummary, StartScanResult } from '@shared/scan'
import { useScan } from '../hooks/ScanContext'
import { CATEGORY_COLORS } from '../lib/categories'
import { formatAge, formatBytes } from '../lib/format'
import { BroomIcon, FolderIcon } from './Icons'

/** What the last scan found, at a glance: split by category and what can be cleaned. */
export function LastScanPanel({ scan, summary }: { scan: StartScanResult; summary: ScanSummary }) {
  const { t, i18n } = useTranslation()
  const { revision } = useScan()
  const locale = i18n.language
  const [now] = useState(() => Date.now())
  const [categories, setCategories] = useState<CategoriesResult | null>(null)
  const [insights, setInsights] = useState<InsightsResult | null>(null)

  useEffect(() => {
    let active = true
    const request = { scanId: scan.scanId }
    void window.api.getCategories(request).then((r) => { if (active) setCategories(r) }, () => undefined)
    void window.api.getInsights(request).then((r) => { if (active) setInsights(r) }, () => undefined)
    return () => { active = false }
  }, [scan.scanId, revision])

  const total = categories?.totalSize ?? summary.totalBytes
  const reclaimable = insights ? insights.cachesTotal + insights.devFoldersTotal + insights.downloads.oldTotalSize : 0

  return (
    <section className="card p-5" data-testid="last-scan">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold" title={scan.rootPath}>{t('home.lastScan.title', { path: scan.rootPath })}</h3>
          <p className="text-sm text-muted">
            {t('home.lastScan.subtitle', { size: formatBytes(total, locale), age: formatAge(summary.finishedAt, now, locale) })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {reclaimable > 0 && (
            <Link to="/insights" className="btn"><BroomIcon /> {t('home.lastScan.clean', { size: formatBytes(reclaimable, locale) })}</Link>
          )}
          <Link to="/explorer" className="btn btn-primary"><FolderIcon /> {t('scan.openExplorer')}</Link>
        </div>
      </div>
      {/* The height is reserved so nothing jumps when the figures arrive. */}
      <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full bg-panel2" aria-hidden="true">
        {categories?.categories.map((c) => (
          <span key={c.id} className="h-full" style={{ width: `${(c.size / Math.max(1, total)) * 100}%`, background: CATEGORY_COLORS[c.id] }} />
        ))}
      </div>
      <ul className="mt-3 flex min-h-5 flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {categories?.categories.slice(0, 7).map((c) => (
          <li key={c.id}>
            <Link to="/categories" className="flex items-center gap-2 hover:text-accent">
              <span className="size-2.5 rounded-full" style={{ background: CATEGORY_COLORS[c.id] }} aria-hidden="true" />
              <span className="text-muted">{t(`categories.names.${c.id}`)}</span>
              <span className="font-medium tabular-nums">{formatBytes(c.size, locale)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
