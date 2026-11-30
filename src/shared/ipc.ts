import type { DriveInfo } from './types'

/** IPC channel names shared by main, preload and renderer. */
export const IPC = {
  appInfo: 'app:info',
  drivesList: 'drives:list'
} as const

export interface AppInfo {
  name: string
  version: string
  /** `process.platform` value: 'win32' | 'darwin' | 'linux' | ... */
  platform: string
}

/** API exposed on `window.api` by the preload script. */
export interface DiskSweepApi {
  getAppInfo(): Promise<AppInfo>
  listDrives(): Promise<DriveInfo[]>
}
