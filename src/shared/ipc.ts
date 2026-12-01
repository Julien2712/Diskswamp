import type {
  ChildrenRequest, ChildrenResult, NodePathRequest, PathSegment, ScanProgress, ScanSummary, StartScanResult
} from './scan'
import type { DriveInfo } from './types'

/** IPC channel names shared by main, preload and renderer. */
export const IPC = {
  appInfo: 'app:info',
  drivesList: 'drives:list',
  scanStart: 'scan:start',
  scanCancel: 'scan:cancel',
  scanChildren: 'scan:children',
  scanNodePath: 'scan:node-path',
  scanProgress: 'scan:progress',
  scanDone: 'scan:done',
  relaunchAsAdmin: 'app:relaunch-admin'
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
  startScan(rootPath: string): Promise<StartScanResult>
  cancelScan(): Promise<void>
  getChildren(request: ChildrenRequest): Promise<ChildrenResult>
  /** Folders from the scan root down to `nodeId` (inclusive). */
  getNodePath(request: NodePathRequest): Promise<PathSegment[]>
  /** Subscribe to live progress; returns an unsubscribe function. */
  onScanProgress(callback: (progress: ScanProgress) => void): () => void
  onScanDone(callback: (summary: ScanSummary) => void): () => void
  /** Windows only: restarts the app with administrator rights. Resolves false if refused/unavailable. */
  relaunchAsAdmin(): Promise<boolean>
}
