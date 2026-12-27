import { cpus } from 'node:os'
import { ipcMain, type BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import type {
  ChildrenRequest, ChildrenResult, NodePathRequest, PathSegment, RestoredScan, ScanSummary, SearchRequest, SearchResult,
  StartScanResult, TreemapRequest, TreemapResult
} from '@shared/scan'
import { LastScanFile } from '../persist/last-scan'
import { chooseConcurrency } from '../scanner/concurrency'
import { createMftRunner } from '../scanner/mft/mft-runner'
import { WorkerExecutor } from '../scanner/executor'
import { ScanManager, type ActiveScan } from '../scanner/scan-manager'

/** The scan whose tree is currently browsable. Starting a new scan replaces it. */
let current: ActiveScan | null = null
let currentRunning = false

/** True while the current scan has not finished (its tree is still incomplete). */
export function isScanRunning(): boolean {
  return currentRunning
}

const finishedHooks: ((scan: ActiveScan, summary: ScanSummary) => void)[] = []

/** Called after every scan that ends (finished, cancelled or failed). */
export function onScanFinished(hook: (scan: ActiveScan, summary: ScanSummary) => void): void {
  finishedHooks.push(hook)
}

const readyHooks: ((scan: ActiveScan) => void)[] = []

/** Called in the background once a complete tree is available (fresh or reopened), to prepare analyses. */
export function onScanReady(hook: (scan: ActiveScan) => void): void {
  readyHooks.push(hook)
}

/** One hook per turn of the event loop, so the window keeps answering between two analyses. */
function runReadyHooks(scan: ActiveScan): void {
  readyHooks.forEach((hook, i) => {
    setTimeout(() => {
      if (current !== scan || currentRunning) return
      try {
        hook(scan)
      } catch {
        // preparing an analysis is only an optimisation
      }
    }, 400 * (i + 1))
  })
}

export function getCurrentScan(): ActiveScan | null {
  return current
}

export function registerScanIpc(
  getWindow: () => BrowserWindow | null,
  workerPath: string,
  mftWorkerPath: string,
  lastScanPath: string
): void {
  const lastScan = new LastScanFile(lastScanPath)
  let savedVersion = -1
  let saveTimer: NodeJS.Timeout | null = null
  /** Keeps the saved copy up to date, including after deletions. */
  const scheduleSave = (scan: ActiveScan, summary: ScanSummary): void => {
    if (saveTimer) clearInterval(saveTimer)
    savedVersion = -1
    const saveIfChanged = (): void => {
      if (current !== scan || scan.store.version === savedVersion) return
      savedVersion = scan.store.version
      void lastScan.save(scan.store, summary).catch(() => undefined)
    }
    saveTimer = setInterval(saveIfChanged, 4000)
    saveTimer.unref()
  }

  const send = (channel: string, payload: unknown): void => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
  }

  const manager = new ScanManager({
    createExecutor: () => new WorkerExecutor(workerPath),
    concurrency: chooseConcurrency(cpus().length, process.platform, process.env),
    fast: createMftRunner(mftWorkerPath),
    onProgress: (progress) => send(IPC.scanProgress, progress)
  })

  ipcMain.handle(IPC.scanStart, (_event, rootPath: unknown): StartScanResult => {
    if (typeof rootPath !== 'string' || rootPath.length === 0) throw new Error('Invalid scan root')
    current?.cancel()
    const scan = manager.start(rootPath)
    current = scan
    currentRunning = true
    void scan.done.then((summary) => {
      if (current === scan) currentRunning = false
      send(IPC.scanDone, summary)
      if (summary.status === 'done' && current === scan) {
        scheduleSave(scan, summary)
        runReadyHooks(scan)
      }
      for (const hook of finishedHooks) {
        try {
          hook(scan, summary)
        } catch {
          // a failing hook must never break scanning
        }
      }
    })
    return { scanId: scan.scanId, rootNodeId: scan.store.rootId, rootPath }
  })

  ipcMain.handle(IPC.scanRestore, async (): Promise<RestoredScan | null> => {
    if (!current) {
      const saved = await lastScan.load()
      if (!saved) return null
      // A scan may have been started while the file was being read: it wins.
      if (!current) {
        const scan = manager.adopt(saved.store, saved.summary)
        current = scan
        scheduleSave(scan, saved.summary)
        savedVersion = scan.store.version
        runReadyHooks(scan)
      }
    }
    if (currentRunning) return null
    const scan = current
    return { scan: { scanId: scan.scanId, rootNodeId: scan.store.rootId, rootPath: scan.store.rootPath }, summary: await scan.done }
  })

  ipcMain.handle(IPC.scanTreemap, (_event, request: TreemapRequest): TreemapResult => {
    if (!current || current.scanId !== request.scanId) return { nodeSize: 0, children: [] }
    return current.store.getTreemap(request.nodeId)
  })

  ipcMain.handle(IPC.scanSearch, (_event, request: SearchRequest): SearchResult => {
    if (!current || current.scanId !== request.scanId || typeof request.query !== 'string') return { hits: [], total: 0 }
    return current.store.search(request.query.slice(0, 200), Math.min(200, request.limit ?? 60))
  })

  ipcMain.handle(IPC.scanCancel, () => {
    current?.cancel()
  })

  ipcMain.handle(IPC.scanChildren, (_event, request: ChildrenRequest): ChildrenResult => {
    if (!current || current.scanId !== request.scanId) return { entries: [], totalEntries: 0, nodeSize: 0 }
    const { entries, total, nodeSize } = current.store.getChildren(request.nodeId, request.limit)
    return { entries, totalEntries: total, nodeSize }
  })

  ipcMain.handle(IPC.scanNodePath, (_event, request: NodePathRequest): PathSegment[] => {
    if (!current || current.scanId !== request.scanId) return []
    const chain: PathSegment[] = []
    let node = current.store.getNode(request.nodeId)
    while (node) {
      chain.push({ nodeId: node.id, name: node.name })
      node = node.parent >= 0 ? current.store.getNode(node.parent) : undefined
    }
    return chain.reverse()
  })
}
