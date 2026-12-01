import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { CategoriesResult, CategoryId } from '@shared/categories'
import type { StartScanResult } from '@shared/scan'
import { useScan } from '../hooks/ScanContext'
import { useDeleteFlow } from '../hooks/useDeleteFlow'
import { formatBytes } from '../lib/format'

/** One colour per category, used by the left list, the stacked bar and the item rows. */
export const CATEGORY_COLORS: Record<CategoryId, string> = {
  games: '#8b5cf6',
  apps: '#3b82f6',
  office: '#0ea5e9',
  pictures: '#ec4899',
  videos: '#f97316',
  music: '#14b8a6',
  dev: '#22c55e',
  archives: '#eab308',
  caches: '#94a3b8',
  system: '#64748b',
  other: '#a8a29e'
}

export function Categories() {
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
  return <CategoriesContent key={scan.scanId} scan={scan} />
}

function CategoriesContent({ scan }: { scan: StartScanResult }) {
  const { t, i18n } = useTranslation()
  const { running, revision } = useScan()
  const [data, setData] = useState<CategoriesResult | null>(null)
  const [failed, setFailed] = useState(false)
  const [selectedId, setSelectedId] = useState<CategoryId | null>(null)
  const locale = i18n.language
  const flow = useDeleteFlow(scan.scanId)

  useEffect(() => {
    if (running) return
    let active = true
    void window.api.getCategories({ scanId: scan.scanId }).then(
      (result) => { if (active) { setData(result); setFailed(false) } },
      () => { if (active) setFailed(true) }
    )
    return () => { active = false }
  }, [scan.scanId, running, revision])

  if (running) return <p className="text-muted" data-testid="categories-waiting">{t('insights.waiting')}</p>
  if (failed) return <p className="text-danger">{t('insights.error')}</p>
  if (!data) return <p className="text-muted">{t('explorer.loading')}</p>

  const selected = data.categories.find((c) => c.id === selectedId) ?? data.categories[0]
  const total = Math.max(1, data.totalSize)

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-5" data-testid="categories-page">
      <div>
        <h2 className="text-3xl font-semibold tracking-tight">{t('categories.title')}</h2>
        <p className="text-sm text-muted">{t('categories.subtitle', { size: formatBytes(data.totalSize, locale) })}</p>
      </div>

      <div className="flex h-3 overflow-hidden rounded-full bg-panel2" aria-hidden="true">
        {data.categories.map((c) => (
          <div key={c.id} style={{ width: `${(c.size / total) * 100}%`, background: CATEGORY_COLORS[c.id] }} title={t(`categories.names.${c.id}`)} />
        ))}
      </div>

      <div className="grid min-h-0 gap-5 lg:grid-cols-[18rem_1fr]">
        <ul className="card flex flex-col gap-1 self-start p-2" data-testid="category-list">
          {data.categories.map((c) => {
            const active = c.id === selected?.id
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  aria-pressed={active}
                  data-testid={`category-${c.id}`}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${active ? 'bg-accent-soft' : 'hover:bg-panel2'}`}
                >
                  <span className="size-3 shrink-0 rounded-full" style={{ background: CATEGORY_COLORS[c.id] }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{t(`categories.names.${c.id}`)}</span>
                    <span className="block text-xs text-muted">{Math.round((c.size / total) * 100)} %</span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{formatBytes(c.size, locale)}</span>
                </button>
              </li>
            )
          })}
        </ul>

        {selected && (
          <div className="card p-5" data-testid="category-detail">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-semibold">
                  <span className="size-3 rounded-full" style={{ background: CATEGORY_COLORS[selected.id] }} />
                  {t(`categories.names.${selected.id}`)}
                </h3>
                <p className="text-xs text-muted">{t(`categories.hints.${selected.id}`)}</p>
              </div>
              <span className="text-xl font-semibold tabular-nums">{formatBytes(selected.size, locale)}</span>
            </div>
            <ul className="divide-y divide-line">
              {selected.items.map((item) => (
                <li key={item.path} className="flex items-center gap-3 py-2 text-sm" data-testid="category-item">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium" title={item.path}>{item.name}</div>
                    <div className="truncate text-xs text-muted" title={item.path}>{item.path}</div>
                  </div>
                  <span className="w-20 shrink-0 text-right tabular-nums">{formatBytes(item.size, locale)}</span>
                  <button type="button" className="btn btn-sm" onClick={() => void window.api.revealItem({ scanId: scan.scanId, path: item.path })}>
                    {t('menu.reveal')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost-danger"
                    onClick={() => flow.request({ name: item.name, path: item.path, size: item.size, items: item.items, kind: item.kind }, false)}
                  >
                    {t('menu.trash')}
                  </button>
                </li>
              ))}
            </ul>
            {selected.items.length === 0 && <p className="text-sm text-muted">{t('insights.nothing')}</p>}
            {selected.itemCount > selected.items.length && (
              <p className="mt-3 text-xs text-muted">{t('categories.more')}</p>
            )}
          </div>
        )}
      </div>
      {flow.dialog}
    </section>
  )
}
