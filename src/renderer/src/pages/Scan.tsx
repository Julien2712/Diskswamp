import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useScan } from '../hooks/ScanContext'
import { formatBytes } from '../lib/format'

function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000)
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

export function Scan() {
  const { t, i18n } = useTranslation()
  const { scan, progress, summary, running, error, cancel } = useScan()
  const nf = new Intl.NumberFormat(i18n.language)
  const [elevationRefused, setElevationRefused] = useState(false)

  const relaunch = (): void => {
    setElevationRefused(false)
    void window.api.relaunchAsAdmin().then((ok) => {
      if (!ok) setElevationRefused(true)
    })
  }

  if (!scan && !error) {
    return (
      <section className="mx-auto max-w-3xl space-y-3">
        <p className="text-slate-500">{t('scan.none')}</p>
        <Link to="/" className="text-sky-600 underline">{t('scan.back')}</Link>
      </section>
    )
  }

  const bytes = summary?.totalBytes ?? progress?.bytesScanned ?? 0
  const files = summary?.files ?? progress?.filesScanned ?? 0
  const dirs = summary?.dirs ?? progress?.dirsScanned ?? 0
  const skipped = summary?.skipped ?? progress?.skipped ?? 0

  return (
    <section className="mx-auto max-w-3xl space-y-4" data-testid="scan-page">
      <h2 className="text-2xl font-semibold">{t('scan.title', { path: scan?.rootPath ?? '' })}</h2>
      {error && <p role="alert" className="text-red-600">{t('scan.error')}</p>}

      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
        <p className="text-3xl font-semibold" data-testid="scan-bytes">{formatBytes(bytes, i18n.language)}</p>
        <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
          <div><dt className="text-slate-500">{t('scan.files')}</dt><dd data-testid="scan-files">{nf.format(files)}</dd></div>
          <div><dt className="text-slate-500">{t('scan.folders')}</dt><dd>{nf.format(dirs)}</dd></div>
          <div><dt className="text-slate-500">{t('scan.skipped')}</dt><dd>{nf.format(skipped)}</dd></div>
        </dl>
        {running && progress && (
          <p className="mt-3 truncate text-xs text-slate-500" title={progress.currentPath}>{progress.currentPath}</p>
        )}
      </div>

      <div className="flex items-center gap-3">
        {running && (
          <button type="button" onClick={cancel} className="rounded bg-red-600 px-3 py-1.5 text-sm text-white">
            {t('scan.cancel')}
          </button>
        )}
        {summary && (
          <p className="text-sm text-slate-600 dark:text-slate-300" data-testid="scan-status">
            {t(`scan.status.${summary.status}`, { duration: formatDuration(summary.elapsedMs) })}
          </p>
        )}
        <Link to="/explorer" className="rounded bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-700" data-testid="open-explorer">
          {t('scan.openExplorer')}
        </Link>
        <Link to="/" className="text-sm text-sky-600 underline">{t('scan.back')}</Link>
      </div>

      {summary?.status === 'done' && (
        <p className="text-sm text-slate-500" data-testid="scan-mode">
          {t(`scan.mode.${summary.mode}`)}
        </p>
      )}

      {summary?.fastUnavailable === 'not-admin' && (
        <div
          role="note"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          data-testid="admin-banner"
        >
          <p className="font-medium">{t('scan.admin.title')}</p>
          <p className="mt-1">{t('scan.admin.body')}</p>
          <button
            type="button"
            onClick={relaunch}
            className="mt-3 rounded bg-amber-600 px-3 py-1.5 text-white hover:bg-amber-700"
          >
            {t('scan.admin.button')}
          </button>
          {elevationRefused && <p className="mt-2 text-red-700 dark:text-red-300">{t('scan.admin.refused')}</p>}
        </div>
      )}

      {summary?.fastUnavailable === 'error' && (
        <p className="text-xs text-slate-500" data-testid="fast-error">
          {t('scan.fastError', { message: summary.fastMessage ?? '' })}
        </p>
      )}

      {summary && summary.skippedSample.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">{t('scan.skippedList', { count: summary.skipped })}</summary>
          <ul className="mt-2 max-h-48 overflow-auto font-mono text-xs">
            {summary.skippedSample.map((s) => (
              <li key={s.path}>{s.code} — {s.path}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
