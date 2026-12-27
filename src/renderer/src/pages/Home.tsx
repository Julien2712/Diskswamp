import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import type { AppInfo } from '@shared/ipc'
import { DriveCard } from '../components/DriveCard'
import { UPDATE_CHECK_KEY, updateCheckEnabled } from '../components/UpdateBanner'
import { AppsIcon, BoltIcon, CompareIcon, CopyIcon, FolderIcon, GridIcon, RefreshIcon, SparklesIcon } from '../components/Icons'
import { LastScanPanel } from '../components/LastScanPanel'
import { useScan } from '../hooks/ScanContext'
import { useDrives } from '../hooks/useDrives'

export function Home() {
  const { t } = useTranslation()
  const [info, setInfo] = useState<AppInfo | null>(null)
  const { drives, loading, error, refresh } = useDrives()
  const { start, scan, summary, running } = useScan()
  const navigate = useNavigate()

  useEffect(() => {
    let cancelled = false
    window.api
      .getAppInfo()
      .then((value) => { if (!cancelled) setInfo(value) })
      .catch(() => { /* preload unavailable (plain browser): ignore */ })
    return () => { cancelled = true }
  }, [])

  const pickFolder = (): void => {
    void window.api.pickFolder().then((path) => {
      if (path) {
        void start(path)
        void navigate('/scan')
      }
    })
  }

  const [checkUpdates, setCheckUpdates] = useState(updateCheckEnabled)
  const tools: { to: string; icon: ReactNode; name: string; desc: string; id: string; needsScan: boolean }[] = [
    { to: '/explorer', icon: <FolderIcon />, name: t('home.tools.explorer.name'), desc: t('home.tools.explorer.desc'), id: 'tool-explorer', needsScan: true },
    { to: '/categories', icon: <GridIcon />, name: t('home.tools.categories.name'), desc: t('home.tools.categories.desc'), id: 'tool-categories', needsScan: true },
    { to: '/insights', icon: <SparklesIcon />, name: t('home.tools.insights.name'), desc: t('home.tools.insights.desc'), id: 'tool-insights', needsScan: true },
    { to: '/duplicates', icon: <CopyIcon />, name: t('home.tools.duplicates.name'), desc: t('home.tools.duplicates.desc'), id: 'tool-duplicates', needsScan: true },
    { to: '/compare', icon: <CompareIcon />, name: t('home.tools.compare.name'), desc: t('home.tools.compare.desc'), id: 'tool-compare', needsScan: true },
    { to: '/programs', icon: <AppsIcon />, name: t('home.tools.programs.name'), desc: t('home.tools.programs.desc'), id: 'tool-programs', needsScan: false },
    { to: '/startup', icon: <BoltIcon />, name: t('home.tools.startup.name'), desc: t('home.tools.startup.desc'), id: 'tool-startup', needsScan: false }
  ]

  return (
    <section className="mx-auto w-full max-w-6xl space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl" data-testid="home-title">{t('home.title')}</h2>
          <p className="mt-1 text-sm text-muted">{t('app.tagline')}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={refresh} className="btn"><RefreshIcon /> {t('drives.refresh')}</button>
          <button type="button" onClick={pickFolder} disabled={running} className="btn" data-testid="pick-folder"><FolderIcon /> {t('drives.pickFolder')}</button>
        </div>
      </div>

      <div>
        {loading && drives.length === 0 && <p className="text-sm text-muted">{t('drives.loading')}</p>}
        {error && <p role="alert" className="text-sm text-danger">{t('drives.error')}</p>}
        {!loading && !error && drives.length === 0 && <p className="text-sm text-muted">{t('drives.empty')}</p>}
        <div className={`grid gap-4 ${drives.length > 1 ? 'lg:grid-cols-2' : ''}`} data-testid="drive-list">
          {drives.map((drive) => (
            <DriveCard
              key={drive.id}
              drive={drive}
              disabled={running}
              onScan={(d) => {
                void start(d.mountPoint)
                void navigate('/scan')
              }}
            />
          ))}
        </div>
      </div>

      {scan && summary && !running && <LastScanPanel key={scan.scanId} scan={scan} summary={summary} />}

      <div>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h3 className="text-lg font-semibold">{t('home.tools.title')}</h3>
          {!scan && <p className="text-sm text-muted">{t('home.tools.needScan')}</p>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {tools.map((tool) => {
            const locked = !scan && tool.needsScan
            return (
              <Link
                key={tool.to}
                to={locked ? '/' : tool.to}
                onClick={(e) => { if (locked) e.preventDefault() }}
                aria-disabled={locked}
                data-testid={tool.id}
                className={`flex gap-3 rounded-xl border border-line bg-panel p-4 transition-colors ${locked ? 'cursor-not-allowed opacity-50' : 'hover:border-accent'}`}
              >
                <span className="mt-0.5 shrink-0 text-accent">{tool.icon}</span>
                <span>
                  <span className="block font-semibold">{tool.name}</span>
                  <span className="mt-0.5 block text-sm text-muted">{tool.desc}</span>
                </span>
              </Link>
            )
          })}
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
