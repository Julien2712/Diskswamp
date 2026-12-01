import { useTranslation } from 'react-i18next'
import type { DriveInfo } from '@shared/types'
import { formatBytes, usedPercent } from '../lib/format'
import { DriveIcon } from './Icons'

function barColor(percent: number): string {
  if (percent >= 90) return 'bg-danger'
  if (percent >= 75) return 'bg-warn'
  return 'bg-accent'
}

export function DriveCard({ drive, onScan }: { drive: DriveInfo; onScan: (drive: DriveInfo) => void }) {
  const { t, i18n } = useTranslation()
  const percent = usedPercent(drive.usedBytes, drive.totalBytes)
  const title = drive.label ? `${drive.label} (${drive.mountPoint})` : drive.mountPoint

  return (
    <article className="card flex flex-col gap-4 p-5 transition hover:-translate-y-0.5 hover:shadow-pop" data-testid="drive-card">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent"><DriveIcon /></span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold">{title}</h3>
          {drive.fsType && <span className="text-xs text-muted">{drive.fsType}</span>}
        </div>
        <span className="text-lg font-semibold tabular-nums">{Math.round(percent)}%</span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-panel2"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        aria-label={t('drives.usage', { percent: Math.round(percent) })}
      >
        <div className={`h-full rounded-full transition-all duration-500 ${barColor(percent)}`} style={{ width: `${percent}%` }} />
      </div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-sm">
            {t('drives.usedOfTotal', { used: formatBytes(drive.usedBytes, i18n.language), total: formatBytes(drive.totalBytes, i18n.language) })}
          </p>
          <p className="text-xs text-muted">{t('drives.free', { free: formatBytes(drive.freeBytes, i18n.language) })}</p>
        </div>
        <button type="button" onClick={() => onScan(drive)} className="btn btn-primary" data-testid="scan-button">
          {t('drives.scan')}
        </button>
      </div>
    </article>
  )
}
