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
      className="m-auto w-[28rem] max-w-[92vw] rounded-2xl border border-line bg-panel p-0 text-fg shadow-pop backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      data-testid="confirm-dialog"
    >
      <div className="space-y-4 p-6">
        <h2 className="text-lg font-semibold">
          {permanent ? t('delete.permanentTitle') : t('delete.trashTitle')}
        </h2>
        <div className="rounded-lg bg-panel2 p-3 text-sm">
          <p className="break-all font-medium">{entry.name}</p>
          <p className="mt-1 whitespace-pre-line break-all text-xs text-muted">{entry.path}</p>
          <p className="mt-2 text-xs text-muted">
            {size}
            {entry.kind === 'dir' && ` · ${t('explorer.items', { count: entry.items })}`}
          </p>
        </div>
        <p className="text-sm text-fg">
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
            className="btn"
            data-testid="confirm-cancel"
          >
            {t('delete.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!canConfirm}
            className={`btn ${permanent ? 'btn-danger' : 'btn-primary'}`}
            data-testid="confirm-ok"
          >
            {busy ? t('delete.working') : permanent ? t('delete.permanentConfirm') : t('delete.trashConfirm')}
          </button>
        </div>
      </div>
    </dialog>
  )
}
