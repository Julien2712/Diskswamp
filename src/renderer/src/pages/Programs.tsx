import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ProgramInfo, ProgramsResult } from '@shared/programs'
import { TrashIcon } from '../components/Icons'
import { formatBytes } from '../lib/format'

type Sort = 'size' | 'used' | 'name'

export function Programs() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const [data, setData] = useState<ProgramsResult | null>(null)
  const [failed, setFailed] = useState(false)
  const [sort, setSort] = useState<Sort>('size')
  const [query, setQuery] = useState('')
  const [confirm, setConfirm] = useState<ProgramInfo | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    void window.api.listPrograms().then(
      (r) => { if (active) { setData(r); setFailed(false) } },
      () => { if (active) setFailed(true) }
    )
    return () => { active = false }
  }, [reload])

  const date = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }), [locale])
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (data?.programs ?? []).filter((p) => !q || `${p.name} ${p.publisher}`.toLowerCase().includes(q))
    const cmp: Record<Sort, (a: ProgramInfo, b: ProgramInfo) => number> = {
      size: (a, b) => b.sizeBytes - a.sizeBytes,
      // never-seen programs first: they are the best uninstall candidates
      used: (a, b) => (a.lastUsedAt ?? 0) - (b.lastUsedAt ?? 0),
      name: (a, b) => a.name.localeCompare(b.name, locale)
    }
    return [...list].sort(cmp[sort])
  }, [data, query, sort, locale])

  async function uninstall(p: ProgramInfo) {
    setConfirm(null)
    try {
      await window.api.uninstallProgram({ id: p.id })
      setMessage(t(data?.platform === 'darwin' ? 'programs.trashed' : 'programs.started', { name: p.name }))
      if (data?.platform === 'darwin') setReload((n) => n + 1)
    } catch {
      setMessage(t('programs.failed', { name: p.name }))
    }
  }

  if (failed) return <p role="alert" className="text-danger">{t('programs.error')}</p>
  if (!data) return <p className="text-muted">{t('programs.loading')}</p>
  if (!data.supported) {
    return (
      <section className="mx-auto max-w-3xl space-y-3" data-testid="programs-unsupported">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('programs.title')}</h2>
        <div className="card p-6 text-sm text-muted">{t('programs.unsupported')}</div>
      </section>
    )
  }

  const total = rows.reduce((s, p) => s + p.sizeBytes, 0)
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-5" data-testid="programs-page">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('programs.title')}</h2>
        <p className="text-sm text-muted">{t('programs.subtitle', { count: rows.length, size: formatBytes(total, locale) })}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('programs.search')}
          aria-label={t('programs.search')} className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-2 text-sm"
        />
        <div className="segmented" role="group">
          {(['size', 'used', 'name'] as const).map((s) => (
            <button key={s} type="button" aria-pressed={sort === s} onClick={() => setSort(s)}>{t(`programs.sort.${s}`)}</button>
          ))}
        </div>
      </div>
      {message && <p role="status" className="card p-3 text-sm">{message}</p>}
      <ul className="card divide-y divide-line px-3" data-testid="programs-list">
        {rows.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-3 text-sm" data-testid="program-item">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium" title={p.name}>{p.name}</p>
              <p className="truncate text-xs text-muted">{[p.publisher, p.version].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="hidden w-36 text-right text-xs text-muted sm:block">
              {p.lastUsedAt ? t('programs.lastUsed', { date: date.format(p.lastUsedAt) }) : t('programs.neverSeen')}
            </div>
            <div className="w-24 text-right font-semibold tabular-nums">{p.sizeBytes > 0 ? formatBytes(p.sizeBytes, locale) : '—'}</div>
            <button type="button" className="btn btn-sm btn-ghost-danger px-2" title={t('programs.uninstall')} aria-label={`${t('programs.uninstall')} ${p.name}`} onClick={() => setConfirm(p)}>
              <TrashIcon />
            </button>
          </li>
        ))}
        {rows.length === 0 && <li className="py-6 text-center text-muted">{t('programs.none')}</li>}
      </ul>
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={t('programs.uninstall')}>
          <div className="card w-full max-w-md space-y-4 p-6">
            <h3 className="text-lg font-semibold">{t('programs.confirmTitle', { name: confirm.name })}</h3>
            <p className="text-sm text-muted">{t('programs.confirmBody')}</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setConfirm(null)}>{t('delete.cancel')}</button>
              <button type="button" className="btn btn-danger" onClick={() => void uninstall(confirm)}>{t('programs.uninstall')}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
