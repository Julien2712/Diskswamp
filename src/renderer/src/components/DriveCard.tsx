import { useTranslation } from 'react-i18next'
import type { DriveInfo } from '@shared/types'
import { formatBytes, usedPercent } from '../lib/format'
import { DriveIcon } from './Icons'

function level(percent: number): { bar: string; text: string } {
  if (percent >= 90) return { bar: 'bg-danger', text: 'text-danger' }
  if (percent >= 75) return { bar: 'bg-warn', text: 'text-warn' }
  return { bar: 'bg-accent', text: 'text-ok' }
}

export function DriveCard({ drive, disabled, onScan }: { drive: DriveInfo; disabled: boolean; onScan: (drive: DriveInfo) => void }) {
  const { t, i18n } = useTranslation()
  const percent = usedPercent(drive.usedBytes, drive.totalBytes)
  const rounded = Math.round(percent)
  const tone = level(percent)

  return (
    <article className="card flex flex-col gap-4 p-5" data-testid="drive-card">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-panel2 text-muted"><DriveIcon /></span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold" title={drive.mountPoint}>{drive.label ? `${drive.label} (${drive.mountPoint})` : drive.mountPoint}</h3>
          <p className="text-xs text-muted">{[drive.fsType?.toUpperCase(), formatBytes(drive.totalBytes, i18n.language)].filter(Boolean).join(' · ')}</p>
        </div>
        <button type="button" onClick={() => onScan(drive)} disabled={disabled} className="btn btn-primary" data-testid="scan-button">
          {t('drives.scan')}
        </button>
      </div>
      <div>
        <div
          className="h-2.5 overflow-hidden rounded-full bg-panel2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={rounded}
          aria-label={t('drives.usage', { percent: rounded })}
        >
          <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${Math.max(percent, 1)}%` }} />
        </div>
        <div className="mt-2 flex items-baseline justify-between gap-3 text-sm">
          <p className={`text-lg font-semibold tabular-nums ${tone.text}`}>{t('drives.free', { free: formatBytes(drive.freeBytes, i18n.language) })}</p>
          <p className="tabular-nums text-muted">{t('drives.usage', { percent: rounded })}</p>
        </div>
      </div>
    </article>
  )
}
