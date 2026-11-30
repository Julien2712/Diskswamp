import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type DiskSweepApi } from '@shared/ipc'

const api: DiskSweepApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC.appInfo),
  listDrives: () => ipcRenderer.invoke(IPC.drivesList)
}

contextBridge.exposeInMainWorld('api', api)
