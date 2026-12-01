import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type DiskSweepApi } from '@shared/ipc'
import type { ScanProgress, ScanSummary } from '@shared/scan'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: DiskSweepApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC.appInfo),
  listDrives: () => ipcRenderer.invoke(IPC.drivesList),
  startScan: (rootPath) => ipcRenderer.invoke(IPC.scanStart, rootPath),
  cancelScan: () => ipcRenderer.invoke(IPC.scanCancel),
  getChildren: (request) => ipcRenderer.invoke(IPC.scanChildren, request),
  getNodePath: (request) => ipcRenderer.invoke(IPC.scanNodePath, request),
  onScanProgress: (callback) => subscribe<ScanProgress>(IPC.scanProgress, callback),
  onScanDone: (callback) => subscribe<ScanSummary>(IPC.scanDone, callback),
  relaunchAsAdmin: () => ipcRenderer.invoke(IPC.relaunchAsAdmin)
}

contextBridge.exposeInMainWorld('api', api)
