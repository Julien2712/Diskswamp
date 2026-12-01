import { cpus } from 'node:os'
import { ipcMain, type BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import type { ChildrenRequest, ChildrenResult, NodePathRequest, PathSegment, StartScanResult } from '@shared/scan'
import { chooseConcurrency } from '../scanner/concurrency'
import { createMftRunner } from '../scanner/mft/mft-runner'
import { WorkerExecutor } from '../scanner/executor'
import { ScanManager, type ActiveScan } from '../scanner/scan-manager'

/** The scan whose tree is currently browsable. Starting a new scan replaces it. */
let current: ActiveScan | null = null

export function getCurrentScan(): ActiveScan | null {
  return current
}

export function registerScanIpc(
  getWindow: () => BrowserWindow | null,
  workerPath: string,
  mftWorkerPath: string
): void {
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
    void scan.done.then((summary) => send(IPC.scanDone, summary))
    return { scanId: scan.scanId, rootNodeId: scan.store.rootId, rootPath }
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
