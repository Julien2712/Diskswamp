import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { PathSegment, StartScanResult, TreeEntry } from '@shared/scan'
import { Breadcrumb } from '../components/Breadcrumb'
import { TreeView } from '../components/TreeView'
import { Treemap } from '../components/Treemap'
import { useChildren } from '../hooks/useChildren'
import { useScan } from '../hooks/ScanContext'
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
  const { summary, running } = useScan()
  const tree = useTree(scan.scanId, scan.rootNodeId, running)
  const [view, setViewState] = useState<View>(loadView)
  const [focus, setFocus] = useState<PathSegment[]>([{ nodeId: scan.rootNodeId, name: scan.rootPath }])
  const [selectedDir, setSelectedDir] = useState<number | null>(null)

  const focusId = focus[focus.length - 1]?.nodeId ?? scan.rootNodeId
  const treemapData = useChildren(scan.scanId, focusId, TREEMAP_LIMIT, running && view === 'treemap')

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
    setSelectedDir(entry.nodeId)
  }

  const goUp = (): void => {
    if (focus.length > 1) applyFocus(focus.slice(0, -1))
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
          onSelectDir={(entry) => setSelectedDir(entry.nodeId)}
        />
      ) : (
        <Treemap data={treemapData} onOpen={openFolder} />
      )}
    </section>
  )
}
