import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useScan } from '../hooks/ScanContext'
import type { AppInfo } from '@shared/ipc'
import { DriveCard } from '../components/DriveCard'
import { useDrives } from '../hooks/useDrives'
import { formatBytes } from '../lib/format'

export function Home() {
  const { t, i18n } = useTranslation()
  const [info, setInfo] = useState<AppInfo | null>(null)
  const { drives, loading, error, refresh } = useDrives()
  const { start } = useScan()
  const navigate = useNavigate()

  useEffect(() => {
    let cancelled = false
    window.api
      .getAppInfo()
      .then((value) => {
        if (!cancelled) setInfo(value)
      })
      .catch(() => {
        // preload unavailable (e.g. plain browser): ignore
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section className="mx-auto w-full max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-3xl font-semibold tracking-tight" data-testid="home-title">
          {t('home.title')}
        </h2>
        <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            void window.api.pickFolder().then((path) => {
              if (path) {
                void start(path)
                void navigate('/scan')
              }
            })
          }}
          className="btn btn-primary"
          data-testid="pick-folder"
        >
          {t('drives.pickFolder')}
        </button>
        <button
          type="button"
          onClick={refresh}
          className="btn"
        >
          {t('drives.refresh')}
        </button>
        </div>
      </div>
      <p className="-mt-3 text-muted">{t('app.tagline')}</p>

      {drives.length > 0 && (
        <div className="card flex flex-wrap items-center gap-x-10 gap-y-3 bg-gradient-to-br from-accent-soft to-panel p-6" data-testid="home-summary">
          {[
            { label: t('home.totalUsed'), value: formatBytes(drives.reduce((n, d) => n + d.usedBytes, 0), i18n.language), tone: '' },
            { label: t('home.totalFree'), value: formatBytes(drives.reduce((n, d) => n + d.freeBytes, 0), i18n.language), tone: 'text-ok' },
            { label: t('home.totalDrives'), value: String(drives.length), tone: '' }
          ].map((s) => (
            <div key={s.label}>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">{s.label}</p>
              <p className={`text-3xl font-semibold tracking-tight tabular-nums ${s.tone}`}>{s.value}</p>
            </div>
          ))}
        </div>
      )}

      {loading && <p className="text-sm text-muted">{t('drives.loading')}</p>}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t('drives.error')}
        </p>
      )}
      {!loading && !error && drives.length === 0 && (
        <p className="text-sm text-muted">{t('drives.empty')}</p>
      )}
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

      {info && (
        <p className="pt-2 text-xs text-muted" data-testid="app-version">
          {t('home.version', { version: info.version, platform: info.platform })}
        </p>
      )}
    </section>
  )
}
