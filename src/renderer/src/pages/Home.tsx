import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import type { AppInfo } from '@shared/ipc'
import { DriveCard, Ring } from '../components/DriveCard'
import { UPDATE_CHECK_KEY, updateCheckEnabled } from '../components/UpdateBanner'
import { AppsIcon, BoltIcon, CompareIcon, CopyIcon, FolderIcon, GridIcon, RefreshIcon, SparklesIcon } from '../components/Icons'
import { useScan } from '../hooks/ScanContext'
import { useDrives } from '../hooks/useDrives'
import { formatBytes, usedPercent } from '../lib/format'

export function Home() {
  const { t, i18n } = useTranslation()
  const [info, setInfo] = useState<AppInfo | null>(null)
  const { drives, loading, error, refresh } = useDrives()
  const { start, scan, running } = useScan()
  const navigate = useNavigate()
  const locale = i18n.language

  useEffect(() => {
    let cancelled = false
    window.api
      .getAppInfo()
      .then((value) => { if (!cancelled) setInfo(value) })
      .catch(() => { /* preload unavailable (plain browser): ignore */ })
    return () => { cancelled = true }
  }, [])

  const used = drives.reduce((n, d) => n + d.usedBytes, 0)
  const free = drives.reduce((n, d) => n + d.freeBytes, 0)
  const percent = usedPercent(used, used + free)

  const pickFolder = (): void => {
    void window.api.pickFolder().then((path) => {
      if (path) {
        void start(path)
        void navigate('/scan')
      }
    })
  }

  const [checkUpdates, setCheckUpdates] = useState(updateCheckEnabled)
  const tools: { to: string; icon: ReactNode; name: string; desc: string; id: string; tone: string; needsScan: boolean }[] = [
    { to: '/explorer', icon: <FolderIcon />, name: t('home.tools.explorer.name'), desc: t('home.tools.explorer.desc'), id: 'tool-explorer', tone: 'bg-accent-soft text-accent', needsScan: true },
    { to: '/categories', icon: <GridIcon />, name: t('home.tools.categories.name'), desc: t('home.tools.categories.desc'), id: 'tool-categories', tone: 'bg-ok-soft text-ok', needsScan: true },
    { to: '/insights', icon: <SparklesIcon />, name: t('home.tools.insights.name'), desc: t('home.tools.insights.desc'), id: 'tool-insights', tone: 'bg-warn-soft text-warn', needsScan: true },
    { to: '/duplicates', icon: <CopyIcon />, name: t('home.tools.duplicates.name'), desc: t('home.tools.duplicates.desc'), id: 'tool-duplicates', tone: 'bg-accent-soft text-accent', needsScan: true },
    { to: '/compare', icon: <CompareIcon />, name: t('home.tools.compare.name'), desc: t('home.tools.compare.desc'), id: 'tool-compare', tone: 'bg-ok-soft text-ok', needsScan: true },
    { to: '/programs', icon: <AppsIcon />, name: t('home.tools.programs.name'), desc: t('home.tools.programs.desc'), id: 'tool-programs', tone: 'bg-warn-soft text-warn', needsScan: false },
    { to: '/startup', icon: <BoltIcon />, name: t('home.tools.startup.name'), desc: t('home.tools.startup.desc'), id: 'tool-startup', tone: 'bg-accent-soft text-accent', needsScan: false }
  ]

  return (
    <section className="mx-auto w-full max-w-5xl space-y-8">
      {/* Hero */}
      <div className="card relative overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-28 size-80 rounded-full bg-accent/20 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full bg-ok/10 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center gap-x-10 gap-y-6">
          {drives.length > 0 && (
            <Ring percent={percent} size={148} stroke={12}>
              <div className="text-center">
                <p className="text-3xl font-semibold tabular-nums">{Math.round(percent)}<span className="text-base text-muted">%</span></p>
                <p className="text-[11px] uppercase tracking-wide text-muted">{t('home.used')}</p>
              </div>
            </Ring>
          )}
          <div className="min-w-0 flex-1 basis-72" data-testid="home-summary">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl" data-testid="home-title">{t('home.title')}</h2>
            <p className="mt-1 text-muted">{t('app.tagline')}</p>
            {drives.length > 0 && (
              <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
                {[
                  { label: t('home.totalUsed'), value: formatBytes(used, locale), tone: '' },
                  { label: t('home.totalFree'), value: formatBytes(free, locale), tone: 'text-ok' },
                  { label: t('home.totalDrives'), value: String(drives.length), tone: '' }
                ].map((s) => (
                  <div key={s.label}>
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted">{s.label}</dt>
                    <dd className={`text-2xl font-semibold tabular-nums ${s.tone}`}>{s.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" onClick={pickFolder} className="btn btn-primary" data-testid="pick-folder">
                <FolderIcon /> {t('drives.pickFolder')}
              </button>
              <button type="button" onClick={refresh} className="btn">
                <RefreshIcon /> {t('drives.refresh')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Tools */}
      <div>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h3 className="text-lg font-semibold">{t('home.tools.title')}</h3>
          {scan ? (
            <p className="truncate text-xs text-muted">{running ? t('scan.running') : t('home.tools.ready', { path: scan.rootPath })}</p>
          ) : (
            <p className="text-xs text-muted">{t('home.tools.needScan')}</p>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <Link
              key={tool.to}
              to={scan || !tool.needsScan ? tool.to : '/'}
              onClick={(e) => { if (!scan && tool.needsScan) e.preventDefault() }}
              aria-disabled={!scan && tool.needsScan}
              data-testid={tool.id}
              className={`card flex flex-col gap-3 p-5 transition ${scan || !tool.needsScan ? 'hover:-translate-y-0.5 hover:shadow-pop' : 'cursor-not-allowed opacity-55'}`}
            >
              <span className={`grid size-10 place-items-center rounded-xl ${tool.tone}`}>{tool.icon}</span>
              <div>
                <p className="font-semibold">{tool.name}</p>
                <p className="mt-0.5 text-sm text-muted">{tool.desc}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Drives */}
      <div>
        <h3 className="mb-3 text-lg font-semibold">{t('home.drives')}</h3>
        {loading && <p className="text-sm text-muted">{t('drives.loading')}</p>}
        {error && <p role="alert" className="text-sm text-danger">{t('drives.error')}</p>}
        {!loading && !error && drives.length === 0 && <p className="text-sm text-muted">{t('drives.empty')}</p>}
        <div className="grid gap-5 lg:grid-cols-2" data-testid="drive-list">
          {drives.map((drive) => (
            <DriveCard
              key={drive.id}
              drive={drive}
              onScan={(d) => {
                void start(d.mountPoint)
                void navigate('/scan')
              }}
            />
          ))}
        </div>
      </div>

      {info && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <p data-testid="app-version">{t('home.version', { version: info.version, platform: info.platform })}</p>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox" data-testid="update-check-toggle" checked={checkUpdates}
              onChange={(e) => {
                setCheckUpdates(e.target.checked)
                try { localStorage.setItem(UPDATE_CHECK_KEY, e.target.checked ? 'on' : 'off') } catch { /* no storage */ }
              }}
            />
            {t('update.toggle')}
          </label>
        </div>
      )}
    </section>
  )
}
