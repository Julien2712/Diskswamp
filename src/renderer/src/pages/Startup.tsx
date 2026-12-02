import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { StartupItem, StartupResult, StartupSource } from '@shared/startup'

/** Items that keep the machine working (drivers, security): shown with a "better keep" hint. */
const KEEP = new Set(['antivirus', 'nvidia', 'amd', 'realtek'])
const ORDER: StartupSource[] = ['registry', 'folder', 'autostart', 'task', 'service']

export function Startup() {
  const { t } = useTranslation()
  const [data, setData] = useState<StartupResult | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void window.api.listStartup().then(
      (r) => { if (active) setData(r) },
      () => { if (active) setFailed(true) }
    )
    return () => { active = false }
  }, [])

  const groups = useMemo(
    () => ORDER.map((source) => ({ source, items: (data?.items ?? []).filter((i) => i.source === source) })).filter((g) => g.items.length > 0),
    [data]
  )

  async function toggle(item: StartupItem) {
    setBusy(item.id)
    setError(null)
    try {
      await window.api.setStartupEnabled({ id: item.id, enabled: !item.enabled })
      setData((d) => (d ? { ...d, items: d.items.map((i) => (i.id === item.id ? { ...i, enabled: !item.enabled } : i)) } : d))
    } catch {
      setError(t(item.needsAdmin ? 'startup.needsAdmin' : 'startup.failed', { name: item.name }))
    } finally {
      setBusy(null)
    }
  }

  if (failed) return <p role="alert" className="text-danger">{t('startup.error')}</p>
  if (!data) return <p className="text-muted">{t('startup.loading')}</p>
  if (!data.supported) {
    return (
      <section className="mx-auto max-w-3xl space-y-3" data-testid="startup-unsupported">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('startup.title')}</h2>
        <div className="card p-6 text-sm text-muted">{t('startup.unsupported')}</div>
      </section>
    )
  }

  const active = data.items.filter((i) => i.enabled).length
  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-5" data-testid="startup-page">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('startup.title')}</h2>
        <p className="text-sm text-muted">{t('startup.subtitle', { active, total: data.items.length })}</p>
      </div>
      <p className="card p-3 text-sm text-muted">{t('startup.reassure')}</p>
      {error && <p role="alert" className="card p-3 text-sm text-danger">{error}</p>}
      {groups.length === 0 && <p className="text-muted">{t('startup.none')}</p>}
      {groups.map((g) => (
        <div key={g.source} className="space-y-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">{t(`startup.sources.${g.source}`)}</h3>
          <ul className="card divide-y divide-line px-3" data-testid={`startup-group-${g.source}`}>
            {g.items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-3 text-sm" data-testid="startup-item">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    <span className="truncate">{i.name}</span>
                    {i.known && KEEP.has(i.known) && <span className="rounded-md bg-warn-soft px-2 py-0.5 text-[10px] font-semibold uppercase text-warn">{t('startup.keep')}</span>}
                  </p>
                  <p className="text-xs text-muted">{i.known ? t(`startup.known.${i.known}`) : t(`startup.generic.${i.source}`)}</p>
                  <p className="truncate text-[11px] text-muted/70" title={i.command}>{i.command}</p>
                </div>
                <button
                  type="button" role="switch" aria-checked={i.enabled} disabled={busy === i.id}
                  aria-label={`${i.name}: ${i.enabled ? t('startup.on') : t('startup.off')}`}
                  onClick={() => void toggle(i)}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${i.enabled ? 'bg-accent' : 'bg-line'}`}
                >
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${i.enabled ? 'left-[22px]' : 'left-0.5'}`} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
