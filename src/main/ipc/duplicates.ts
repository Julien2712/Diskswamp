import { ipcMain, type BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import type { DuplicatesProgress, DuplicatesRequest, DuplicatesResult } from '@shared/duplicates'
import { collectCandidates, DEFAULT_FIND_OPTIONS, findDuplicates } from '../duplicates/duplicates'
import { getCurrentScan, isScanRunning } from './scan'

let cancelRequested = false
let running = false

export function registerDuplicatesIpc(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IPC.duplicatesStart, async (_event, request: DuplicatesRequest): Promise<DuplicatesResult> => {
    const scan = getCurrentScan()
    if (!scan || scan.scanId !== request.scanId) throw new Error('No such scan')
    if (isScanRunning()) throw new Error('Scan running')
    if (running) throw new Error('Already running')
    running = true
    cancelRequested = false
    let lastSent = 0
    try {
      const candidates = collectCandidates(scan.store, DEFAULT_FIND_OPTIONS.minBytes)
      const result = await findDuplicates(candidates, {
        ...DEFAULT_FIND_OPTIONS,
        isCancelled: () => cancelRequested,
        onProgress: (phase, done, total, bytesHashed) => {
          const now = Date.now()
          if (now - lastSent < 100 && done < total) return
          lastSent = now
          const payload: DuplicatesProgress = { scanId: scan.scanId, phase, done, total, bytesHashed }
          getWindow()?.webContents.send(IPC.duplicatesProgress, payload)
        }
      })
      return { scanId: scan.scanId, ...result }
    } finally {
      running = false
    }
  })
  ipcMain.handle(IPC.duplicatesCancel, (): void => {
    cancelRequested = true
  })
}
