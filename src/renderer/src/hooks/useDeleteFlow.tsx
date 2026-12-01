import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDeleteDialog, type DeleteTarget } from '../components/ConfirmDeleteDialog'
import { formatBytes } from '../lib/format'
import { useScan } from './ScanContext'
import { useToast } from './ToastContext'

export interface DeleteFlow {
  /** Opens the confirmation (or explains why deleting is not possible right now). */
  request: (target: DeleteTarget | DeleteTarget[], permanent: boolean) => void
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
  const [pending, setPending] = useState<{ targets: DeleteTarget[]; permanent: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const request = (input: DeleteTarget | DeleteTarget[], permanent: boolean): void => {
    const targets = (Array.isArray(input) ? input : [input]).filter((x) => x.kind !== 'small')
    if (targets.length === 0) return
    if (running) {
      toast.show('info', t('delete.waitScan'))
      return
    }
    setPending({ targets, permanent })
  }

  const confirm = async (): Promise<void> => {
    if (!pending) return
    const { targets, permanent } = pending
    const label = targets.length === 1 ? (targets[0]?.name ?? '') : t('delete.manyItems', { count: targets.length })
    setBusy(true)
    try {
      const results = await window.api.deleteItems({ scanId, paths: targets.map((x) => x.path), permanent })
      const done = results.filter((r) => r.ok)
      const failed = results.find((r) => !r.ok)
      const size = formatBytes(done.reduce((n, r) => n + r.freedBytes, 0), i18n.language)
      if (done.length > 0) {
        toast.show('success', t(permanent ? 'delete.successPermanent' : 'delete.successTrash', { name: label, size }))
        for (const target of targets) if (done.some((r) => r.path === target.path)) onDeleted?.(target)
      }
      if (failed) {
        const code = failed.error?.code ?? 'FAILED'
        toast.show('error', t(`delete.errors.${code}`, { name: failed.path, message: failed.error?.message ?? '' }))
      }
    } catch {
      toast.show('error', t('delete.errors.FAILED', { name: label, message: '' }))
    } finally {
      setBusy(false)
      setPending(null)
      bumpRevision()
    }
  }

  const dialog = pending ? (
    <ConfirmDeleteDialog
      entry={
        pending.targets.length === 1 && pending.targets[0]
          ? pending.targets[0]
          : {
              name: t('delete.manyItems', { count: pending.targets.length }),
              path: pending.targets.slice(0, 5).map((x) => x.path).join('\n') + (pending.targets.length > 5 ? `\n… +${pending.targets.length - 5}` : ''),
              size: pending.targets.reduce((n, x) => n + x.size, 0),
              items: pending.targets.reduce((n, x) => n + x.items, 0),
              kind: 'file'
            }
      }
      permanent={pending.permanent}
      busy={busy}
      onConfirm={() => void confirm()}
      onCancel={() => setPending(null)}
    />
  ) : null

  return { request, dialog }
}
