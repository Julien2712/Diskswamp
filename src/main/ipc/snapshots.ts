import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import type { CompareResult, SnapshotDeleteRequest, SnapshotMeta, SnapshotsCompareRequest, SnapshotsListRequest } from '@shared/snapshots'
import { buildSnapshot, compareSnapshots, rootHash, SnapshotStore } from '../snapshots/snapshots'
import { getCurrentScan, onScanFinished } from './scan'

/** Saves a snapshot after every completed scan and serves comparisons with earlier ones. */
export function registerSnapshotsIpc(directory: string): void {
  const store = new SnapshotStore(directory)

  onScanFinished((scan, summary) => {
    if (summary.status !== 'done') return
    const snapshot = buildSnapshot(scan.store, summary.finishedAt)
    void store.save(snapshot).catch(() => undefined)
  })

  ipcMain.handle(IPC.snapshotsList, async (_event, request: SnapshotsListRequest): Promise<SnapshotMeta[]> => {
    const scan = getCurrentScan()
    if (!scan || scan.scanId !== request.scanId) return []
    // The scan's own snapshot must not be offered as "previous" (also true for a scan reopened from disk).
    const own = `${rootHash(scan.store.rootPath)}-${(await scan.done).finishedAt}`
    return (await store.list(scan.store.rootPath)).filter((m) => m.id !== own)
  })

  ipcMain.handle(IPC.snapshotsCompare, async (_event, request: SnapshotsCompareRequest): Promise<CompareResult> => {
    const scan = getCurrentScan()
    if (!scan || scan.scanId !== request.scanId) throw new Error('No such scan')
    const previous = await store.load(request.snapshotId)
    if (!previous || previous.rootPath.toLowerCase() !== scan.store.rootPath.toLowerCase()) throw new Error('Unknown snapshot')
    return compareSnapshots(previous, buildSnapshot(scan.store, Date.now()))
  })

  ipcMain.handle(IPC.snapshotsDelete, async (_event, request: SnapshotDeleteRequest): Promise<void> => {
    await store.remove(request.snapshotId)
  })
}
