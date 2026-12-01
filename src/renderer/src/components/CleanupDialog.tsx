import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CacheInsight } from '@shared/insights'
import { useScan } from '../hooks/ScanContext'
import { useToast } from '../hooks/ToastContext'
import { formatBytes } from '../lib/format'

interface CleanupDialogProps {
  scanId: number
  caches: CacheInsight[]
  onClose: () => void
}

/** Summary of every cache marked "safe", then one confirmation to empty them all. */
export function CleanupDialog({ scanId, caches, onClose }: CleanupDialogProps) {
  const { t, i18n } = useTranslation()
  const { bumpRevision } = useScan()
  const toast = useToast()
  const ref = useRef<HTMLDialogElement>(null)
  const [permanent, setPermanent] = useState(false)
  const [busy, setBusy] = useState(false)
  const total = caches.reduce((n, c) => n + c.size, 0)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const run = async (): Promise<void> => {
    setBusy(true)
    try {
      const paths = caches.flatMap((c) => c.items.map((i) => i.path))
      const results = await window.api.deleteItems({ scanId, paths, permanent })
      const freed = results.reduce((n, r) => n + (r.ok ? r.freedBytes : 0), 0)
      const failed = results.filter((r) => !r.ok).length
      toast.show(failed === 0 ? 'success' : 'info', t('cleanup.done', { size: formatBytes(freed, i18n.language), failed }))
    } catch {
      toast.show('error', t('delete.errors.FAILED', { name: t('cleanup.title'), message: '' }))
    } finally {
      setBusy(false)
      bumpRevision()
      onClose()
    }
  }

  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose() }}
      className="m-auto w-[30rem] max-w-[92vw] rounded-2xl border border-line bg-panel p-0 text-fg shadow-pop backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      data-testid="cleanup-dialog"
    >
      <div className="space-y-4 p-6">
        <h2 className="text-lg font-semibold">{t('cleanup.title')}</h2>
        <p className="text-sm text-muted">{t('cleanup.body')}</p>
        <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-xl bg-panel2 px-3 text-sm">
          {caches.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2">
              <span className="truncate">{t(`insights.caches.${c.id}.name`, { defaultValue: c.id })}</span>
              <span className="tabular-nums text-muted">{formatBytes(c.size, i18n.language)}</span>
            </li>
          ))}
        </ul>
        <p className="text-right text-lg font-semibold tabular-nums">{formatBytes(total, i18n.language)}</p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={permanent} onChange={(e) => setPermanent(e.target.checked)} className="mt-0.5" data-testid="cleanup-permanent" />
          <span>{t('cleanup.permanent')}</span>
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" disabled={busy} onClick={onClose} data-testid="cleanup-cancel">{t('delete.cancel')}</button>
          <button type="button" className={`btn ${permanent ? 'btn-danger' : 'btn-primary'}`} disabled={busy} onClick={() => void run()} data-testid="cleanup-confirm">
            {busy ? t('delete.working') : t('cleanup.confirm')}
          </button>
        </div>
      </div>
    </dialog>
  )
}
