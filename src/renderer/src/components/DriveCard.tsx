import { useTranslation } from 'react-i18next'
import type { DriveInfo } from '@shared/types'
import { formatBytes, usedPercent } from '../lib/format'

function barColor(percent: number): string {
  if (percent >= 90) return 'bg-red-500'
  if (percent >= 75) return 'bg-amber-500'
  return 'bg-sky-500'
}

export function DriveCard({ drive, onScan }: { drive: DriveInfo; onScan: (drive: DriveInfo) => void }) {
  const { t, i18n } = useTranslation()
  const percent = usedPercent(drive.usedBytes, drive.totalBytes)
  const title = drive.label ? `${drive.label} (${drive.mountPoint})` : drive.mountPoint

  return (
    <article
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800"
      data-testid="drive-card"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="truncate font-medium">{title}</h3>
        {drive.fsType && <span className="text-xs text-slate-400">{drive.fsType}</span>}
      </div>
      <div
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        aria-label={t('drives.usage', { percent: Math.round(percent) })}
      >
        <div className={`h-full ${barColor(percent)}`} style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
        {t('drives.usedOfTotal', {
          used: formatBytes(drive.usedBytes, i18n.language),
          total: formatBytes(drive.totalBytes, i18n.language)
        })}
      </p>
      <p className="text-xs text-slate-500">
        {t('drives.free', { free: formatBytes(drive.freeBytes, i18n.language) })}
      </p>
      <button
        type="button"
        onClick={() => onScan(drive)}
        className="mt-3 rounded bg-sky-600 px-3 py-1 text-sm text-white hover:bg-sky-700"
        data-testid="scan-button"
      >
        {t('drives.scan')}
      </button>
    </article>
  )
}
