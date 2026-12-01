import { useTranslation } from 'react-i18next'
import type { DriveInfo } from '@shared/types'
import { formatBytes, usedPercent } from '../lib/format'

function ringColor(percent: number): string {
  if (percent >= 90) return 'var(--danger)'
  if (percent >= 75) return 'var(--warn)'
  return 'var(--accent)'
}

export function Ring({ percent, size = 96, stroke = 9, children }: { percent: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--panel-2)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={ringColor(percent)} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={circumference} strokeDashoffset={circumference * (1 - Math.min(100, percent) / 100)}
          style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(.2,.8,.2,1)' }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  )
}

export function DriveCard({ drive, onScan }: { drive: DriveInfo; onScan: (drive: DriveInfo) => void }) {
  const { t, i18n } = useTranslation()
  const percent = usedPercent(drive.usedBytes, drive.totalBytes)
  const title = drive.label ? `${drive.label} (${drive.mountPoint})` : drive.mountPoint

  return (
    <article className="card group flex items-center gap-5 p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-pop" data-testid="drive-card">
      <Ring percent={percent}>
        <span className="text-xl font-semibold tabular-nums" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} aria-label={t('drives.usage', { percent: Math.round(percent) })}>
          {Math.round(percent)}<span className="text-xs text-muted">%</span>
        </span>
      </Ring>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <h3 className="truncate text-base font-semibold">{title}</h3>
          {drive.fsType && <span className="rounded-md bg-panel2 px-1.5 py-0.5 text-[10px] font-medium uppercase text-muted">{drive.fsType}</span>}
        </div>
        <p className="mt-1 text-sm text-muted">
          {t('drives.usedOfTotal', { used: formatBytes(drive.usedBytes, i18n.language), total: formatBytes(drive.totalBytes, i18n.language) })}
        </p>
        <p className="text-sm font-medium text-ok">{t('drives.free', { free: formatBytes(drive.freeBytes, i18n.language) })}</p>
        <button type="button" onClick={() => onScan(drive)} className="btn btn-primary btn-sm mt-3" data-testid="scan-button">
          {t('drives.scan')}
        </button>
      </div>
    </article>
  )
}
