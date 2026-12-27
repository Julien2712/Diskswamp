import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useDrives } from '../hooks/useDrives'
import { useScan } from '../hooks/ScanContext'
import { formatBytes } from '../lib/format'

function formatDuration(ms: number): string {
  if (ms < 1000) return '< 1s'
  const s = Math.round(ms / 1000)
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

export function Scan() {
  const { t, i18n } = useTranslation()
  const { scan, progress, summary, running, error, cancel } = useScan()
  const nf = new Intl.NumberFormat(i18n.language)
  const { drives } = useDrives()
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
        <p className="text-muted">{t('scan.none')}</p>
        <Link to="/" className="btn">{t('scan.back')}</Link>
      </section>
    )
  }

  const bytes = summary?.totalBytes ?? progress?.bytesScanned ?? 0
  const files = summary?.files ?? progress?.filesScanned ?? 0
  const dirs = summary?.dirs ?? progress?.dirsScanned ?? 0
  // Scanning a whole drive: its used space tells how far we are. Never shows 100 % before the end.
  const usedBytes = drives.find((d) => d.mountPoint === scan?.rootPath)?.usedBytes ?? 0
  const percent = running && usedBytes > 0 ? Math.min(99, Math.floor((bytes / usedBytes) * 100)) : null
  const skipped = summary?.skipped ?? progress?.skipped ?? 0

  return (
    <section className="mx-auto w-full max-w-3xl space-y-5" data-testid="scan-page">
      <h2 className="truncate text-3xl font-semibold tracking-tight" title={scan?.rootPath}>{t('scan.title', { path: scan?.rootPath ?? '' })}</h2>
      {error && <p role="alert" className="text-danger">{t('scan.error')}</p>}

      <div className="card p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <p className="text-5xl font-semibold tracking-tight tabular-nums" data-testid="scan-bytes">{formatBytes(bytes, i18n.language)}</p>
          {running && <p className="text-sm tabular-nums text-muted">{t('scan.running')}{percent !== null && ` ${percent} %`}</p>}
        </div>
        <div
          className="mt-4 h-2.5 overflow-hidden rounded-full bg-panel2" role={running ? 'progressbar' : undefined} aria-label={t('scan.running')}
          {...(percent !== null ? { 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent } : {})}
        >
          {percent === null && running
            ? <div className="h-full w-1/3 animate-[slide_1.3s_ease-in-out_infinite] rounded-full bg-accent" />
            : <div className={`h-full rounded-full transition-[width] duration-300 ${running ? 'bg-accent' : summary?.status === 'done' ? 'bg-ok' : 'bg-muted'}`} style={{ width: `${percent ?? (summary ? 100 : 0)}%` }} />}
        </div>
        <dl className="mt-5 grid grid-cols-3 gap-4">
          {[
            { label: t('scan.files'), value: nf.format(files), id: 'scan-files' },
            { label: t('scan.folders'), value: nf.format(dirs), id: undefined },
            { label: t('scan.skipped'), value: nf.format(skipped), id: undefined }
          ].map((stat) => (
            <div key={stat.label} className="rounded-xl bg-panel2 px-4 py-3">
              <dt className="text-xs text-muted">{stat.label}</dt>
              <dd className="text-lg font-semibold tabular-nums" data-testid={stat.id}>{stat.value}</dd>
            </div>
          ))}
        </dl>
        {running && progress && (
          <p className="mt-4 truncate text-xs text-muted" title={progress.currentPath}>{progress.currentPath}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {running && (
          <button type="button" onClick={cancel} className="btn btn-danger">{t('scan.cancel')}</button>
        )}
        <Link to="/explorer" className="btn btn-primary" data-testid="open-explorer">{t('scan.openExplorer')}</Link>
        <Link to="/" className="btn">{t('scan.back')}</Link>
        {summary && (
          <p className="text-sm text-muted" data-testid="scan-status">
            {t(`scan.status.${summary.status}`, { duration: formatDuration(summary.elapsedMs) })}
          </p>
        )}
      </div>

      {summary?.status === 'done' && (
        <p className="text-sm text-muted" data-testid="scan-mode">{t(`scan.mode.${summary.mode}`)}</p>
      )}

      {summary?.fastUnavailable === 'not-admin' && (
        <div role="note" className="rounded-2xl border border-warn/30 bg-warn-soft p-5 text-sm text-warn" data-testid="admin-banner">
          <p className="font-semibold">{t('scan.admin.title')}</p>
          <p className="mt-1 text-fg">{t('scan.admin.body')}</p>
          <button type="button" onClick={relaunch} className="btn btn-primary mt-3">{t('scan.admin.button')}</button>
          {elevationRefused && <p className="mt-2 text-danger">{t('scan.admin.refused')}</p>}
        </div>
      )}

      {summary?.fastUnavailable === 'error' && (
        <p className="text-xs text-muted" data-testid="fast-error">
          {t('scan.fastError', { message: summary.fastMessage ?? '' })}
        </p>
      )}

      {summary && summary.skippedSample.length > 0 && (
        <details className="card p-4 text-sm">
          <summary className="cursor-pointer font-medium">{t('scan.skippedList', { count: summary.skipped })}</summary>
          <ul className="mt-2 max-h-48 overflow-auto font-mono text-xs text-muted">
            {summary.skippedSample.map((s) => (
              <li key={s.path}>{s.code} — {s.path}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
