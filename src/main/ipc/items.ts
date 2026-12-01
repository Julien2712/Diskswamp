import { rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import { IPC } from '@shared/ipc'
import type { DeleteRequest, DeleteResult, PathRequest } from '@shared/scan'
import { deleteItems } from '../deletion'
import { getCurrentScan, isScanRunning } from './scan'

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string')
}

/** Deletion, reveal and copy actions. Every path is checked against the scan before use. */
export function registerItemsIpc(): void {
  ipcMain.handle(IPC.itemsDelete, async (_event, request: DeleteRequest): Promise<DeleteResult[]> => {
    const scan = getCurrentScan()
    if (!scan || scan.scanId !== request.scanId || !isStringArray(request.paths)) {
      throw new Error('Invalid delete request')
    }
    return deleteItems(
      scan.store,
      request.paths,
      { permanent: request.permanent === true, scanRunning: isScanRunning(), env: { platform: process.platform, homeDir: homedir() } },
      {
        trash: (path) => shell.trashItem(path),
        remove: (path) => rm(path, { recursive: true })
      }
    )
  })

  ipcMain.handle(IPC.itemReveal, (_event, request: PathRequest): boolean => {
    const scan = getCurrentScan()
    if (!scan || scan.scanId !== request.scanId || typeof request.path !== 'string') return false
    if (!scan.store.resolve(request.path, process.platform === 'win32')) return false
    shell.showItemInFolder(request.path)
    return true
  })

  ipcMain.handle(IPC.pickFolder, async (event): Promise<string | null> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options = { properties: ['openDirectory' as const] }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle(IPC.copyText, (_event, text: unknown): void => {
    if (typeof text === 'string' && text.length < 4096) clipboard.writeText(text)
  })
}
