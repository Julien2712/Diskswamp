import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { PathSegment, StartScanResult, TreeEntry } from '@shared/scan'
import { Breadcrumb } from '../components/Breadcrumb'
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog'
import { ContextMenu, type MenuItem } from '../components/ContextMenu'
import { TreeView } from '../components/TreeView'
import { Treemap } from '../components/Treemap'
import { useChildren } from '../hooks/useChildren'
import { useScan } from '../hooks/ScanContext'
import { useToast } from '../hooks/ToastContext'
import { useTree } from '../hooks/useTree'
import { formatBytes } from '../lib/format'
import { flattenTree } from '../lib/tree'

type View = 'list' | 'treemap'
const VIEW_KEY = 'disksweep.explorer.view'
const TREEMAP_LIMIT = 300

function loadView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'treemap' ? 'treemap' : 'list'
  } catch {
    return 'list'
  }
}

export function Explorer() {
  const { t } = useTranslation()
  const { scan } = useScan()
  if (!scan) {
    return (
      <section className="mx-auto max-w-3xl space-y-3">
        <p className="text-slate-500">{t('scan.none')}</p>
        <Link to="/" className="text-sky-600 underline">{t('scan.back')}</Link>
      </section>
    )
  }
  // Keyed by scan id: a new scan remounts the explorer with a clean state.
  return <ExplorerContent key={scan.scanId} scan={scan} />
}

function ExplorerContent({ scan }: { scan: StartScanResult }) {
  const { t, i18n } = useTranslation()
  const { summary, running, revision, bumpRevision } = useScan()
  const toast = useToast()
  const tree = useTree(scan.scanId, scan.rootNodeId, running, revision)
  const [view, setViewState] = useState<View>(loadView)
  const [focus, setFocus] = useState<PathSegment[]>([{ nodeId: scan.rootNodeId, name: scan.rootPath }])
  const [selected, setSelected] = useState<TreeEntry | null>(null)
  const [menu, setMenu] = useState<{ entry: TreeEntry; x: number; y: number } | null>(null)
  const [pending, setPending] = useState<{ entry: TreeEntry; permanent: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const selectedDir = selected?.kind === 'dir' ? selected.nodeId : null

  const focusId = focus[focus.length - 1]?.nodeId ?? scan.rootNodeId
  const treemapData = useChildren(scan.scanId, focusId, TREEMAP_LIMIT, running && view === 'treemap', revision)

  const rows = useMemo(
    () => flattenTree(scan.rootNodeId, { children: tree.children, expanded: tree.expanded }),
    [scan.rootNodeId, tree.children, tree.expanded]
  )

  const { expandPath } = tree
  const applyFocus = useCallback(
    (next: PathSegment[]) => {
      setFocus(next)
      expandPath(next.map((s) => s.nodeId))
    },
    [expandPath]
  )

  const setView = (next: View): void => {
    setViewState(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {
      // per-viewer convenience only
    }
    // List → treemap: zoom on the folder selected in the list.
    if (next === 'treemap' && selectedDir !== null && selectedDir !== focusId) {
      void window.api.getNodePath({ scanId: scan.scanId, nodeId: selectedDir }).then((path) => {
        if (path.length > 0) applyFocus(path)
      })
    }
  }

  const openFolder = (entry: TreeEntry): void => {
    if (entry.nodeId === null) return
    applyFocus([...focus, { nodeId: entry.nodeId, name: entry.name }])
    setSelected(entry)
  }

  const goUp = (): void => {
    if (focus.length > 1) applyFocus(focus.slice(0, -1))
  }

  const requestDelete = (entry: TreeEntry, permanent: boolean): void => {
    if (entry.kind === 'small') return
    if (running) {
      toast.show('info', t('delete.waitScan'))
      return
    }
    setPending({ entry, permanent })
  }

  const confirmDelete = async (): Promise<void> => {
    if (!pending) return
    const { entry, permanent } = pending
    setBusy(true)
    try {
      const [result] = await window.api.deleteItems({ scanId: scan.scanId, paths: [entry.path], permanent })
      if (result?.ok) {
        const size = formatBytes(result.freedBytes, i18n.language)
        toast.show('success', t(permanent ? 'delete.successPermanent' : 'delete.successTrash', { name: entry.name, size }))
        setSelected(null)
        // A zoomed-in folder that no longer exists: go back to its parent.
        const lost = focus.findIndex((s) => s.nodeId === entry.nodeId)
        if (lost > 0) setFocus(focus.slice(0, lost))
      } else {
        const code = result?.error?.code ?? 'FAILED'
        toast.show('error', t(`delete.errors.${code}`, { name: entry.name, message: result?.error?.message ?? '' }))
      }
    } catch {
      toast.show('error', t('delete.errors.FAILED', { name: entry.name, message: '' }))
    } finally {
      setBusy(false)
      setPending(null)
      bumpRevision()
    }
  }

  const menuItems = (entry: TreeEntry): MenuItem[] => [
    ...(entry.kind === 'dir' && entry.hasChildren && view === 'treemap'
      ? [{ id: 'open', label: t('menu.open'), onSelect: () => openFolder(entry) }]
      : []),
    { id: 'reveal', label: t('menu.reveal'), onSelect: () => void window.api.revealItem({ scanId: scan.scanId, path: entry.path }) },
    {
      id: 'copy', label: t('menu.copyPath'),
      onSelect: () => void window.api.copyText(entry.path).then(() => toast.show('info', t('menu.copied')))
    },
    { id: 'trash', label: t('menu.trash'), separator: true, disabled: running, onSelect: () => requestDelete(entry, false) },
    { id: 'permanent', label: t('menu.permanent'), danger: true, disabled: running, onSelect: () => requestDelete(entry, true) }
  ]

  const showMenu = (entry: TreeEntry, x: number, y: number): void => {
    setSelected(entry)
    setMenu({ entry, x, y })
  }

  const total = tree.children.get(scan.rootNodeId)?.nodeSize ?? 0
  const empty = !running && rows.length === 0

  return (
    <section className="mx-auto flex h-full w-full max-w-6xl flex-col gap-3" data-testid="explorer-page">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-xl font-semibold" title={scan.rootPath}>{scan.rootPath}</h2>
          <p className="text-sm text-slate-500" data-testid="explorer-total">
            {formatBytes(total, i18n.language)}
            {running && <span className="ml-2">{t('explorer.scanning')}</span>}
            {summary?.status === 'cancelled' && <span className="ml-2">{t('explorer.partial')}</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label={t('explorer.viewLabel')} className="flex overflow-hidden rounded border border-slate-300 text-sm dark:border-slate-600">
            {(['list', 'treemap'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                data-testid={`view-${v}`}
                className={`px-3 py-1 ${view === v ? 'bg-sky-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
              >
                {t(`explorer.view.${v}`)}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => selected && requestDelete(selected, false)}
            disabled={!selected || selected.kind === 'small' || running}
            title={running ? t('delete.waitScan') : undefined}
            className="rounded border border-red-300 px-3 py-1 text-sm text-red-700 hover:bg-red-50 disabled:opacity-40 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950"
            data-testid="delete-button"
          >
            {t('menu.trash')}
          </button>
          <Link to="/scan" className="rounded border border-slate-300 px-3 py-1 text-sm dark:border-slate-600">
            {t('explorer.scanDetails')}
          </Link>
          <button
            type="button"
            onClick={tree.refresh}
            className="rounded border border-slate-300 px-3 py-1 text-sm hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
          >
            {t('drives.refresh')}
          </button>
        </div>
      </div>

      {view === 'treemap' && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={goUp}
            disabled={focus.length <= 1}
            className="rounded border border-slate-300 px-2 py-1 text-sm disabled:opacity-40 dark:border-slate-600"
            data-testid="treemap-up"
          >
            ↑ {t('explorer.up')}
          </button>
          <Breadcrumb segments={focus} onSelect={(index) => applyFocus(focus.slice(0, index + 1))} />
        </div>
      )}

      {empty ? (
        <p className="text-slate-500">{t('explorer.empty')}</p>
      ) : view === 'list' ? (
        <TreeView
          rows={rows}
          onToggle={tree.toggle}
          onExpand={tree.expand}
          onCollapse={tree.collapse}
          onSelect={setSelected}
          onContextMenu={showMenu}
          onDelete={requestDelete}
        />
      ) : (
        <Treemap data={treemapData} onOpen={openFolder} onContextMenu={showMenu} />
      )}

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.entry)} onClose={() => setMenu(null)} />}
      {pending && (
        <ConfirmDeleteDialog
          entry={pending.entry}
          permanent={pending.permanent}
          busy={busy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setPending(null)}
        />
      )}
    </section>
  )
}
