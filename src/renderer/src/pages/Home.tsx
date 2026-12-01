import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useScan } from '../hooks/ScanContext'
import type { AppInfo } from '@shared/ipc'
import { DriveCard } from '../components/DriveCard'
import { useDrives } from '../hooks/useDrives'

export function Home() {
  const { t } = useTranslation()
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
    <section className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-semibold" data-testid="home-title">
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
          className="rounded bg-sky-600 px-3 py-1 text-sm text-white hover:bg-sky-700"
          data-testid="pick-folder"
        >
          {t('drives.pickFolder')}
        </button>
        <button
          type="button"
          onClick={refresh}
          className="rounded border border-slate-300 px-3 py-1 text-sm hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
        >
          {t('drives.refresh')}
        </button>
        </div>
      </div>
      <p className="text-slate-600 dark:text-slate-300">{t('app.tagline')}</p>

      {loading && <p className="text-sm text-slate-500">{t('drives.loading')}</p>}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {t('drives.error')}
        </p>
      )}
      {!loading && !error && drives.length === 0 && (
        <p className="text-sm text-slate-500">{t('drives.empty')}</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2" data-testid="drive-list">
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
        <p className="text-xs text-slate-400" data-testid="app-version">
          {t('home.version', { version: info.version, platform: info.platform })}
        </p>
      )}
    </section>
  )
}
