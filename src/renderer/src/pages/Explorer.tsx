import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import type { PathSegment, StartScanResult, TreeEntry } from '@shared/scan'
import { ArrowUpIcon } from '../components/Icons'
import { Breadcrumb } from '../components/Breadcrumb'
import { ContextMenu, type MenuItem } from '../components/ContextMenu'
import { TreeView } from '../components/TreeView'
import { Treemap } from '../components/Treemap'
import { useScan } from '../hooks/ScanContext'
import { useDeleteFlow } from '../hooks/useDeleteFlow'
import { useToast } from '../hooks/ToastContext'
import { useTree } from '../hooks/useTree'
import { useTreemap } from '../hooks/useTreemap'
import { formatBytes } from '../lib/format'
import { flattenTree } from '../lib/tree'

type View = 'list' | 'treemap'
const VIEW_KEY = 'disksweep.explorer.view'

/** Passed through the router to open the explorer on a given item (search results, for instance). */
export interface ExplorerTarget {
  nodeId: number
  path: string
}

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
        <p className="text-muted">{t('scan.none')}</p>
        <Link to="/" className="text-accent underline">{t('scan.back')}</Link>
      </section>
    )
  }
  // Keyed by scan id: a new scan remounts the explorer with a clean state.
  return <ExplorerContent key={scan.scanId} scan={scan} />
}

function ExplorerContent({ scan }: { scan: StartScanResult }) {
  const { t, i18n } = useTranslation()
  const { summary, running, revision, progress } = useScan()
  const toast = useToast()
  const tree = useTree(scan.scanId, scan.rootNodeId, running, revision)
  const [view, setViewState] = useState<View>(loadView)
  const [focus, setFocus] = useState<PathSegment[]>([{ nodeId: scan.rootNodeId, name: scan.rootPath }])
  const [selected, setSelected] = useState<TreeEntry | null>(null)
  const [menu, setMenu] = useState<{ entry: TreeEntry; x: number; y: number } | null>(null)
  const selectedDir = selected?.kind === 'dir' ? selected.nodeId : null

  const focusId = focus[focus.length - 1]?.nodeId ?? scan.rootNodeId
  const treemapData = useTreemap(scan.scanId, focusId, view === 'treemap', running, revision)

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

  // The nested treemap can jump several levels at once: ask for the whole path.
  const openFolder = useCallback((nodeId: number): void => {
    void window.api.getNodePath({ scanId: scan.scanId, nodeId }).then((path) => {
      if (path.length > 0) applyFocus(path)
    })
  }, [scan.scanId, applyFocus])

  const location = useLocation()
  const target = location.state as ExplorerTarget | null
  useEffect(() => {
    if (target) openFolder(target.nodeId)
  }, [target, openFolder])

  const goUp = (): void => {
    if (focus.length > 1) applyFocus(focus.slice(0, -1))
  }

  const deleteFlow = useDeleteFlow(scan.scanId, (target) => {
    setSelected(null)
    // A zoomed-in folder that no longer exists: go back to its parent.
    const lost = focus.findIndex((segment) => segment.nodeId === target.nodeId)
    if (lost > 0) setFocus(focus.slice(0, lost))
  })
  const requestDelete = (entry: TreeEntry, permanent: boolean): void => deleteFlow.request(entry, permanent)

  const menuItems = (entry: TreeEntry): MenuItem[] => [
    ...(entry.kind === 'dir' && entry.hasChildren && view === 'treemap'
      ? [{ id: 'open', label: t('menu.open'), onSelect: () => { if (entry.nodeId !== null) openFolder(entry.nodeId) } }]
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
  const empty = rows.length === 0

  return (
    <section className="flex h-full w-full flex-col gap-3" data-testid="explorer-page">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-2xl font-semibold tracking-tight" title={scan.rootPath}>{scan.rootPath}</h2>
          <p className="mt-0.5 text-sm text-muted" data-testid="explorer-total">
            {formatBytes(total, i18n.language)}
            {running && <span className="ml-2">{t('explorer.scanning')}</span>}
            {summary?.status === 'cancelled' && <span className="ml-2">{t('explorer.partial')}</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label={t('explorer.viewLabel')} className="segmented">
            {(['list', 'treemap'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                data-testid={`view-${v}`}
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
            className="btn btn-ghost-danger"
            data-testid="delete-button"
          >
            {t('menu.trash')}
          </button>
          <Link to="/scan" className="btn">
            {t('explorer.scanDetails')}
          </Link>
          <button
            type="button"
            onClick={tree.refresh}
            className="btn"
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
            className="btn btn-sm"
            data-testid="treemap-up"
          >
            <ArrowUpIcon /> {t('explorer.up')}
          </button>
          <Breadcrumb segments={focus} onSelect={(index) => applyFocus(focus.slice(0, index + 1))} />
        </div>
      )}

      {empty ? (
        running ? (
          <p className="text-muted" data-testid="explorer-waiting">
            {t('explorer.waiting', { count: progress?.filesScanned ?? 0 })}
          </p>
        ) : (
          <p className="text-muted">{t('explorer.empty')}</p>
        )
      ) : view === 'list' ? (
        <TreeView
          rows={rows}
          reveal={target?.path}
          onToggle={tree.toggle}
          onExpand={tree.expand}
          onCollapse={tree.collapse}
          onSelect={setSelected}
          onContextMenu={showMenu}
          onDelete={requestDelete}
        />
      ) : (
        <Treemap data={treemapData} viewKey={focusId} onOpen={openFolder} onUp={goUp} onContextMenu={showMenu} />
      )}

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.entry)} onClose={() => setMenu(null)} />}
      {deleteFlow.dialog}
    </section>
  )
}
