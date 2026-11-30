import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import { listDrives } from '../drives'

export function registerDrivesIpc(): void {
  ipcMain.handle(IPC.drivesList, () => listDrives())
}
