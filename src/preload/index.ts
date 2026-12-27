import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type DiskSweepApi } from '@shared/ipc'
import type { DuplicatesProgress } from '@shared/duplicates'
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
  relaunchAsAdmin: () => ipcRenderer.invoke(IPC.relaunchAsAdmin),
  deleteItems: (request) => ipcRenderer.invoke(IPC.itemsDelete, request),
  revealItem: (request) => ipcRenderer.invoke(IPC.itemReveal, request),
  copyText: (text) => ipcRenderer.invoke(IPC.copyText, text),
  pickFolder: () => ipcRenderer.invoke(IPC.pickFolder),
  getInsights: (request) => ipcRenderer.invoke(IPC.insightsGet, request),
  getCategories: (request) => ipcRenderer.invoke(IPC.categoriesGet, request),
  listSnapshots: (request) => ipcRenderer.invoke(IPC.snapshotsList, request),
  compareWithSnapshot: (request) => ipcRenderer.invoke(IPC.snapshotsCompare, request),
  deleteSnapshot: (request) => ipcRenderer.invoke(IPC.snapshotsDelete, request),
  findDuplicates: (request) => ipcRenderer.invoke(IPC.duplicatesStart, request),
  cancelDuplicates: () => ipcRenderer.invoke(IPC.duplicatesCancel),
  getTreemap: (request) => ipcRenderer.invoke(IPC.scanTreemap, request),
  searchScan: (request) => ipcRenderer.invoke(IPC.scanSearch, request),
  restoreScan: () => ipcRenderer.invoke(IPC.scanRestore),
  checkForUpdate: () => ipcRenderer.invoke(IPC.updateCheck),
  listStartup: () => ipcRenderer.invoke(IPC.startupList),
  setStartupEnabled: (request) => ipcRenderer.invoke(IPC.startupToggle, request),
  listPrograms: () => ipcRenderer.invoke(IPC.programsList),
  uninstallProgram: (request) => ipcRenderer.invoke(IPC.programsUninstall, request),
  onDuplicatesProgress: (callback) => subscribe<DuplicatesProgress>(IPC.duplicatesProgress, callback)
}

contextBridge.exposeInMainWorld('api', api)
