import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDeleteDialog, type DeleteTarget } from '../components/ConfirmDeleteDialog'
import { formatBytes } from '../lib/format'
import { useScan } from './ScanContext'
import { useToast } from './ToastContext'

export interface DeleteFlow {
  /** Opens the confirmation (or explains why deleting is not possible right now). */
  request: (target: DeleteTarget, permanent: boolean) => void
  /** Render this once in the page. */
  dialog: ReactNode
}

/**
 * Confirmation, deletion through the main process, feedback and view refresh.
 * Shared by every page that offers a delete action.
 */
export function useDeleteFlow(scanId: number, onDeleted?: (target: DeleteTarget) => void): DeleteFlow {
  const { t, i18n } = useTranslation()
  const { running, bumpRevision } = useScan()
  const toast = useToast()
  const [pending, setPending] = useState<{ target: DeleteTarget; permanent: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const request = (target: DeleteTarget, permanent: boolean): void => {
    if (target.kind === 'small') return
    if (running) {
      toast.show('info', t('delete.waitScan'))
      return
    }
    setPending({ target, permanent })
  }

  const confirm = async (): Promise<void> => {
    if (!pending) return
    const { target, permanent } = pending
    setBusy(true)
    try {
      const [result] = await window.api.deleteItems({ scanId, paths: [target.path], permanent })
      if (result?.ok) {
        const size = formatBytes(result.freedBytes, i18n.language)
        toast.show('success', t(permanent ? 'delete.successPermanent' : 'delete.successTrash', { name: target.name, size }))
        onDeleted?.(target)
      } else {
        const code = result?.error?.code ?? 'FAILED'
        toast.show('error', t(`delete.errors.${code}`, { name: target.name, message: result?.error?.message ?? '' }))
      }
    } catch {
      toast.show('error', t('delete.errors.FAILED', { name: target.name, message: '' }))
    } finally {
      setBusy(false)
      setPending(null)
      bumpRevision()
    }
  }

  const dialog = pending ? (
    <ConfirmDeleteDialog
      entry={pending.target}
      permanent={pending.permanent}
      busy={busy}
      onConfirm={() => void confirm()}
      onCancel={() => setPending(null)}
    />
  ) : null

  return { request, dialog }
}
