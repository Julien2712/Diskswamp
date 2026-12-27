import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { CategoriesResult, CategoryId, CategoryItem } from '@shared/categories'
import type { StartScanResult } from '@shared/scan'
import { useScan } from '../hooks/ScanContext'
import { useDeleteFlow } from '../hooks/useDeleteFlow'
import { FileIcon, FolderIcon, TrashIcon } from '../components/Icons'
import { CATEGORY_COLORS } from '../lib/categories'
import { formatBytes } from '../lib/format'

/** Filter key for games whose platform is unknown. */
const NO_PLATFORM = ''

/** Space used per platform, largest first; empty when no item has one. */
function groupByPlatform(items: CategoryItem[]): [string, number][] {
  if (!items.some((i) => i.platform)) return []
  const sizes = new Map<string, number>()
  for (const i of items) sizes.set(i.platform ?? NO_PLATFORM, (sizes.get(i.platform ?? NO_PLATFORM) ?? 0) + i.size)
  return [...sizes].sort((a, b) => b[1] - a[1])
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
  const [platform, setPlatform] = useState<string | null>(null)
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
  const platforms = groupByPlatform(selected?.items ?? [])
  // Ignored when the list shown has no such platform (another category, or its last game was deleted).
  const shown = platforms.some(([name]) => name === platform) ? platform : null
  const items = (selected?.items ?? []).filter((i) => shown === null || (i.platform ?? NO_PLATFORM) === shown)
  const total = Math.max(1, data.totalSize)

  return (
    <section className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-4" data-testid="categories-page">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('categories.title')}</h2>
          <p className="text-sm text-muted">{t('categories.subtitle', { size: formatBytes(data.totalSize, locale) })}</p>
        </div>
      </div>

      <div className="flex h-3 shrink-0 gap-0.5 overflow-hidden rounded-full bg-panel2" role="group" aria-label={t('categories.title')}>
        {data.categories.map((c) => (
          <button
            key={c.id}
            type="button"
            tabIndex={-1}
            onClick={() => setSelectedId(c.id)}
            style={{ width: `${Math.max(0.6, (c.size / total) * 100)}%`, background: CATEGORY_COLORS[c.id] }}
            className={`h-full transition-opacity hover:opacity-100 ${c.id === selected?.id ? 'opacity-100' : 'opacity-60'}`}
            title={`${t(`categories.names.${c.id}`)} · ${formatBytes(c.size, locale)}`}
            aria-label={t(`categories.names.${c.id}`)}
          />
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] lg:grid-rows-1">
        {/* Category list: chips on narrow windows, a column on wide ones. */}
        <ul
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:mx-0 lg:min-h-0 lg:flex-col lg:gap-1 lg:overflow-y-auto lg:overflow-x-hidden lg:rounded-2xl lg:border lg:border-line lg:bg-panel lg:p-2 lg:pb-2 lg:shadow-card"
          data-testid="category-list"
        >
          {data.categories.map((c) => {
            const active = c.id === selected?.id
            return (
              <li key={c.id} className="shrink-0 lg:shrink">
                <button
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  aria-pressed={active}
                  data-testid={`category-${c.id}`}
                  className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition lg:border-transparent lg:py-2.5 ${
                    active ? 'border-accent bg-accent-soft' : 'border-line bg-panel hover:bg-panel2 lg:bg-transparent'
                  }`}
                >
                  <span className="size-3 shrink-0 rounded-full" style={{ background: CATEGORY_COLORS[c.id] }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{t(`categories.names.${c.id}`)}</span>
                    <span className="hidden text-xs text-muted lg:block">{Math.round((c.size / total) * 100)} %</span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{formatBytes(c.size, locale)}</span>
                </button>
              </li>
            )
          })}
        </ul>

        {selected && (
          <div className="card flex min-h-0 min-w-0 flex-col overflow-hidden" data-testid="category-detail">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 border-b border-line p-4 sm:p-5">
              <div className="min-w-0">
                <h3 className="flex items-center gap-2 text-lg font-semibold">
                  <span className="size-3 shrink-0 rounded-full" style={{ background: CATEGORY_COLORS[selected.id] }} />
                  <span className="truncate">{t(`categories.names.${selected.id}`)}</span>
                </h3>
                <p className="text-xs text-muted">{t(`categories.hints.${selected.id}`)}</p>
              </div>
              <div className="text-right">
                <p className="text-xl font-semibold tabular-nums">{formatBytes(selected.size, locale)}</p>
                <p className="text-xs text-muted">{Math.round((selected.size / total) * 100)} %</p>
              </div>
            </div>

            {platforms.length > 1 && (
              <div className="flex flex-wrap gap-1.5 border-b border-line px-4 py-3 sm:px-5" role="group" aria-label={t('categories.platforms')} data-testid="platforms">
                {platforms.map(([name, size]) => (
                  <button
                    key={name} type="button" aria-pressed={shown === name} onClick={() => setPlatform(shown === name ? null : name)}
                    className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${shown === name ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:bg-panel2'}`}
                  >
                    <span className="font-medium">{name === NO_PLATFORM ? t('categories.names.other') : name}</span>{' '}
                    <span className="tabular-nums opacity-75">{formatBytes(size, locale)}</span>
                  </button>
                ))}
              </div>
            )}

            <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto px-2 sm:px-3">
              {items.map((item) => {
                const share = Math.min(100, (item.size / Math.max(1, selected.size)) * 100)
                return (
                  <li key={item.path} className="group flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm hover:bg-panel2" data-testid="category-item">
                    <span className="shrink-0 text-muted" aria-hidden="true">{item.kind === 'dir' ? <FolderIcon /> : <FileIcon />}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium" title={item.path}>{item.name}</span>
                        {item.platform && <span className="shrink-0 rounded bg-panel2 px-1.5 py-0.5 text-[11px] font-medium text-muted group-hover:bg-line" data-testid="platform">{item.platform}</span>}
                      </div>
                      <div className="truncate text-xs text-muted" title={item.path}>{item.path}</div>
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-panel2 group-hover:bg-line" aria-hidden="true">
                        <div className="h-full rounded-full" style={{ width: `${share}%`, background: CATEGORY_COLORS[selected.id] }} />
                      </div>
                    </div>
                    <span className="w-20 shrink-0 text-right font-medium tabular-nums">{formatBytes(item.size, locale)}</span>
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        className="icon-btn"
                        title={t('menu.reveal')}
                        aria-label={t('menu.reveal')}
                        onClick={() => void window.api.revealItem({ scanId: scan.scanId, path: item.path })}
                      >
                        <FolderIcon />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        title={t('menu.trash')}
                        aria-label={t('menu.trash')}
                        onClick={() => flow.request({ name: item.name, path: item.path, size: item.size, items: item.items, kind: item.kind }, false)}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </li>
                )
              })}
              {selected.items.length === 0 && <li className="p-4 text-sm text-muted">{t('insights.nothing')}</li>}
            </ul>
            {selected.itemCount > selected.items.length && (
              <p className="border-t border-line px-5 py-2 text-xs text-muted">{t('categories.more')}</p>
            )}
          </div>
        )}
      </div>
      {flow.dialog}
    </section>
  )
}
