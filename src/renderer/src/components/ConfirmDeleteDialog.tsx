import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TreeEntry } from '@shared/scan'
import { formatBytes } from '../lib/format'

/** Anything the user can delete: a tree entry or an insight item. */
export type DeleteTarget = Pick<TreeEntry, 'name' | 'path' | 'size' | 'items' | 'kind'> & { nodeId?: number | null }

interface ConfirmDeleteDialogProps {
  entry: DeleteTarget
  permanent: boolean
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Modal confirmation. Permanent deletion additionally needs an explicit acknowledgement. */
export function ConfirmDeleteDialog({ entry, permanent, busy, onConfirm, onCancel }: ConfirmDeleteDialogProps) {
  const { t, i18n } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)
  const [understood, setUnderstood] = useState(false)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const size = formatBytes(entry.size, i18n.language)
  const canConfirm = !busy && (!permanent || understood)

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onCancel()
      }}
      className="m-auto w-[28rem] max-w-[92vw] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
      data-testid="confirm-dialog"
    >
      <div className="space-y-4 p-6">
        <h2 className="text-lg font-semibold">
          {permanent ? t('delete.permanentTitle') : t('delete.trashTitle')}
        </h2>
        <div className="rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-900">
          <p className="break-all font-medium">{entry.name}</p>
          <p className="mt-1 break-all text-xs text-slate-500">{entry.path}</p>
          <p className="mt-2 text-xs text-slate-500">
            {size}
            {entry.kind === 'dir' && ` · ${t('explorer.items', { count: entry.items })}`}
          </p>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {permanent ? t('delete.permanentBody', { size }) : t('delete.trashBody', { size })}
        </p>
        {permanent && (
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={understood}
              onChange={(e) => setUnderstood(e.target.checked)}
              className="mt-0.5"
              data-testid="understand-checkbox"
            />
            <span>{t('delete.understand')}</span>
          </label>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded border border-slate-300 px-4 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:hover:bg-slate-700"
            data-testid="confirm-cancel"
          >
            {t('delete.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!canConfirm}
            className={`rounded px-4 py-1.5 text-sm text-white disabled:opacity-50 ${permanent ? 'bg-red-600 hover:bg-red-700' : 'bg-sky-600 hover:bg-sky-700'}`}
            data-testid="confirm-ok"
          >
            {busy ? t('delete.working') : permanent ? t('delete.permanentConfirm') : t('delete.trashConfirm')}
          </button>
        </div>
      </div>
    </dialog>
  )
}
