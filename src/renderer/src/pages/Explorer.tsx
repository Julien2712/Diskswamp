import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { StartScanResult } from '@shared/scan'
import { TreeView } from '../components/TreeView'
import { useScan } from '../hooks/ScanContext'
import { useTree } from '../hooks/useTree'
import { formatBytes } from '../lib/format'
import { flattenTree } from '../lib/tree'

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
  // Keyed by scan id: a new scan remounts the explorer with a clean tree state.
  return <ExplorerContent key={scan.scanId} scan={scan} />
}

function ExplorerContent({ scan }: { scan: StartScanResult }) {
  const { t, i18n } = useTranslation()
  const { summary, running } = useScan()
  const tree = useTree(scan.scanId, scan.rootNodeId, running)
  const rows = useMemo(
    () => flattenTree(scan.rootNodeId, { children: tree.children, expanded: tree.expanded }),
    [scan.rootNodeId, tree.children, tree.expanded]
  )

  const total = tree.children.get(scan.rootNodeId)?.nodeSize ?? 0
  const empty = !running && rows.length === 0

  return (
    <section className="mx-auto flex h-full max-w-5xl flex-col gap-3" data-testid="explorer-page">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-xl font-semibold" title={scan.rootPath}>{scan.rootPath}</h2>
          <p className="text-sm text-slate-500" data-testid="explorer-total">
            {formatBytes(total, i18n.language)}
            {running && <span className="ml-2">{t('explorer.scanning')}</span>}
            {summary?.status === 'cancelled' && <span className="ml-2">{t('explorer.partial')}</span>}
          </p>
        </div>
        <div className="flex gap-2">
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
      {empty ? <p className="text-slate-500">{t('explorer.empty')}</p> : (
        <TreeView rows={rows} onToggle={tree.toggle} onExpand={tree.expand} onCollapse={tree.collapse} />
      )}
    </section>
  )
}
