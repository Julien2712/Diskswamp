import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { DuplicateGroup, DuplicatesProgress, DuplicatesResult } from '@shared/duplicates'
import type { StartScanResult } from '@shared/scan'
import { FileIcon, FolderIcon } from '../components/Icons'
import { useScan } from '../hooks/ScanContext'
import { useDeleteFlow } from '../hooks/useDeleteFlow'
import { selectAllButOne, selectedBytes, withoutPaths, wouldDeleteAll, type KeepStrategy } from '../lib/duplicates'
import { formatAge, formatBytes } from '../lib/format'

const MAX_GROUPS = 200

export function Duplicates() {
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
  return <DuplicatesContent key={scan.scanId} scan={scan} />
}

function DuplicatesContent({ scan }: { scan: StartScanResult }) {
  const { t, i18n } = useTranslation()
  const { running } = useScan()
  const locale = i18n.language
  const [searching, setSearching] = useState(false)
  const [progress, setProgress] = useState<DuplicatesProgress | null>(null)
  const [result, setResult] = useState<DuplicatesResult | null>(null)
  const [groups, setGroups] = useState<DuplicateGroup[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [failed, setFailed] = useState(false)
  const [now] = useState(() => Date.now())

  const flow = useDeleteFlow(scan.scanId, (target) => {
    setGroups((current) => withoutPaths(current, new Set([target.path])))
    setSelected((current) => {
      const next = new Set(current)
      next.delete(target.path)
      return next
    })
  })

  useEffect(() => window.api.onDuplicatesProgress(setProgress), [])

  const search = (): void => {
    setSearching(true)
    setFailed(false)
    setResult(null)
    setProgress(null)
    setSelected(new Set())
    void window.api.findDuplicates({ scanId: scan.scanId }).then(
      (r) => { setResult(r); setGroups(r.groups); setSearching(false) },
      () => { setFailed(true); setSearching(false) }
    )
  }

  const toggle = (group: DuplicateGroup, path: string): void => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else if (!wouldDeleteAll(group, current, path)) next.add(path)
      return next
    })
  }

  const auto = (strategy: KeepStrategy): void => setSelected(selectAllButOne(groups, strategy))
  const wasted = groups.reduce((n, g) => n + g.size * (g.files.length - 1), 0)
  const freed = selectedBytes(groups, selected)
  const phaseLabel = progress ? t(`duplicates.phase.${progress.phase}`) : t('duplicates.phase.sizes')
  const percent = progress && progress.total > 0 ? Math.min(100, (progress.done / progress.total) * 100) : 0

  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-5" data-testid="duplicates-page">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('duplicates.title')}</h2>
        <p className="text-sm text-muted">{t('duplicates.subtitle')}</p>
      </div>

      {!searching && !result && !failed && (
        <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
          <p className="max-w-xl text-sm text-muted">{t('duplicates.intro')}</p>
          <button type="button" className="btn btn-primary" disabled={running} onClick={search} data-testid="duplicates-start">
            {running ? t('delete.waitScan') : t('duplicates.start')}
          </button>
        </div>
      )}

      {failed && <p role="alert" className="text-danger">{t('duplicates.error')}</p>}

      {searching && (
        <div className="card space-y-3 p-6" data-testid="duplicates-progress">
          <div className="flex items-center justify-between gap-3">
            <p className="font-medium">{phaseLabel}</p>
            <button type="button" className="btn btn-sm" onClick={() => void window.api.cancelDuplicates()}>{t('scan.cancel')}</button>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-panel2">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${percent}%` }} />
          </div>
          {progress && <p className="text-xs text-muted">{progress.done.toLocaleString(locale)} / {progress.total.toLocaleString(locale)} · {formatBytes(progress.bytesHashed, locale)}</p>}
        </div>
      )}

      {result?.cancelled && <p className="text-muted">{t('duplicates.cancelled')}</p>}

      {result && !result.cancelled && (
        <>
          <div className="card flex flex-wrap items-center gap-x-8 gap-y-3 bg-gradient-to-br from-accent-soft to-panel p-6" data-testid="duplicates-summary">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">{t('duplicates.reclaimable')}</p>
              <p className="text-4xl font-semibold tabular-nums">{formatBytes(wasted, locale)}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">{t('duplicates.groupsLabel')}</p>
              <p className="text-2xl font-semibold tabular-nums">{groups.length}</p>
            </div>
            <button type="button" className="btn ml-auto" onClick={search}>{t('duplicates.again')}</button>
          </div>

          {groups.length === 0 ? (
            <p className="text-muted" data-testid="duplicates-none">{t('duplicates.none')}</p>
          ) : (
            <>
              <div className="card sticky top-0 z-10 flex flex-wrap items-center gap-2 p-3">
                <span className="mr-1 text-sm text-muted">{t('duplicates.keep')}</span>
                <button type="button" className="btn btn-sm" onClick={() => auto('oldest')} data-testid="keep-oldest">{t('duplicates.oldest')}</button>
                <button type="button" className="btn btn-sm" onClick={() => auto('newest')}>{t('duplicates.newest')}</button>
                <button type="button" className="btn btn-sm" onClick={() => auto('shortest-path')}>{t('duplicates.shortest')}</button>
                <button type="button" className="btn btn-sm" onClick={() => setSelected(new Set())}>{t('duplicates.clear')}</button>
                <button
                  type="button"
                  className="btn btn-danger ml-auto"
                  disabled={selected.size === 0}
                  data-testid="duplicates-delete"
                  onClick={() => {
                    const targets = groups.flatMap((g) => g.files.filter((f) => selected.has(f.path)).map((f) => ({
                      name: f.path.split(/[\\/]/).pop() ?? f.path, path: f.path, size: g.size, items: 1, kind: 'file' as const
                    })))
                    flow.request(targets, false)
                  }}
                >
                  {t('duplicates.delete', { count: selected.size, size: formatBytes(freed, locale) })}
                </button>
              </div>

              <ul className="space-y-3">
                {groups.slice(0, MAX_GROUPS).map((group) => (
                  <li key={group.id} className="card p-4" data-testid="duplicate-group">
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-medium">
                        {t('duplicates.copies', { count: group.files.length })} · {formatBytes(group.size, locale)}
                      </p>
                      <p className="text-xs text-muted">{t('duplicates.wasted', { size: formatBytes(group.size * (group.files.length - 1), locale) })}</p>
                    </div>
                    <ul className="divide-y divide-line">
                      {group.files.map((file) => {
                        const checked = selected.has(file.path)
                        const lastOne = !checked && wouldDeleteAll(group, selected, file.path)
                        return (
                          <li key={file.path} className="flex items-center gap-3 py-2 text-sm">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={lastOne}
                              onChange={() => toggle(group, file.path)}
                              aria-label={file.path}
                              title={lastOne ? t('duplicates.keepOne') : undefined}
                              data-testid="duplicate-check"
                            />
                            <span className="shrink-0 text-muted"><FileIcon /></span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate" title={file.path}>{file.path}</p>
                              {file.mtimeMs > 0 && <p className="text-xs text-muted">{formatAge(file.mtimeMs, now, locale)}</p>}
                            </div>
                            <button
                              type="button"
                              className="btn btn-sm px-2"
                              title={t('menu.reveal')}
                              aria-label={t('menu.reveal')}
                              onClick={() => void window.api.revealItem({ scanId: scan.scanId, path: file.path })}
                            >
                              <FolderIcon />
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </li>
                ))}
              </ul>
              {groups.length > MAX_GROUPS && <p className="text-xs text-muted">{t('duplicates.capped', { count: MAX_GROUPS })}</p>}
            </>
          )}
          {result.unreadable > 0 && <p className="text-xs text-muted">{t('duplicates.unreadable', { count: result.unreadable })}</p>}
        </>
      )}
      {flow.dialog}
    </section>
  )
}
