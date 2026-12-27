import type {
  ChildrenRequest, ChildrenResult, DeleteRequest, DeleteResult, NodePathRequest, PathRequest, PathSegment,
  RestoredScan, ScanProgress, ScanSummary, SearchRequest, SearchResult, StartScanResult, TreemapRequest, TreemapResult
} from './scan'
import type { CompareResult, SnapshotDeleteRequest, SnapshotMeta, SnapshotsCompareRequest, SnapshotsListRequest } from './snapshots'
import type { UpdateInfo } from './update'
import type { StartupResult, StartupToggleRequest } from './startup'
import type { ProgramsResult, UninstallRequest, UninstallResult } from './programs'
import type { DuplicatesProgress, DuplicatesRequest, DuplicatesResult } from './duplicates'
import type { CategoriesRequest, CategoriesResult } from './categories'
import type { InsightsRequest, InsightsResult } from './insights'
import type { DriveInfo } from './types'

/** IPC channel names shared by main, preload and renderer. */
export const IPC = {
  appInfo: 'app:info',
  drivesList: 'drives:list',
  scanStart: 'scan:start',
  scanCancel: 'scan:cancel',
  scanChildren: 'scan:children',
  scanNodePath: 'scan:node-path',
  scanTreemap: 'scan:treemap',
  scanSearch: 'scan:search',
  scanRestore: 'scan:restore',
  scanProgress: 'scan:progress',
  scanDone: 'scan:done',
  relaunchAsAdmin: 'app:relaunch-admin',
  itemsDelete: 'items:delete',
  itemReveal: 'items:reveal',
  copyText: 'clipboard:write',
  pickFolder: 'dialog:pick-folder',
  insightsGet: 'insights:get',
  categoriesGet: 'categories:get',
  snapshotsList: 'snapshots:list',
  snapshotsCompare: 'snapshots:compare',
  snapshotsDelete: 'snapshots:delete',
  duplicatesStart: 'duplicates:start',
  duplicatesCancel: 'duplicates:cancel',
  duplicatesProgress: 'duplicates:progress',
  programsList: 'programs:list',
  programsUninstall: 'programs:uninstall',
  updateCheck: 'update:check',
  startupList: 'startup:list',
  startupToggle: 'startup:toggle'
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
  /** A folder and its visible descendants, several levels deep. */
  getTreemap(request: TreemapRequest): Promise<TreemapResult>
  /** Folders and big files whose name contains the query, largest first. */
  searchScan(request: SearchRequest): Promise<SearchResult>
  /** The last finished scan, reopened from disk (null if none, or if a scan was already started). */
  restoreScan(): Promise<RestoredScan | null>
  /** Subscribe to live progress; returns an unsubscribe function. */
  onScanProgress(callback: (progress: ScanProgress) => void): () => void
  onScanDone(callback: (summary: ScanSummary) => void): () => void
  /** Moves items shown by the scan to the trash (or deletes them for good). One result per item. */
  deleteItems(request: DeleteRequest): Promise<DeleteResult[]>
  /** Shows an item in the system file manager. */
  revealItem(request: PathRequest): Promise<boolean>
  copyText(text: string): Promise<void>
  /** Biggest files, caches, developer folders and old downloads found by the current scan. */
  getInsights(request: InsightsRequest): Promise<InsightsResult>
  /** Everything the scan found, split into games, apps, office, media, dev, system… */
  getCategories(request: CategoriesRequest): Promise<CategoriesResult>
  /** Earlier scans of the same root, newest first (saved automatically after each scan). */
  listSnapshots(request: SnapshotsListRequest): Promise<SnapshotMeta[]>
  compareWithSnapshot(request: SnapshotsCompareRequest): Promise<CompareResult>
  deleteSnapshot(request: SnapshotDeleteRequest): Promise<void>
  /** Finds identical files among the big files of the finished scan. Resolves when done or cancelled. */
  findDuplicates(request: DuplicatesRequest): Promise<DuplicatesResult>
  cancelDuplicates(): Promise<void>
  checkForUpdate(): Promise<UpdateInfo>
  listStartup(): Promise<StartupResult>
  setStartupEnabled(request: StartupToggleRequest): Promise<void>
  listPrograms(): Promise<ProgramsResult>
  uninstallProgram(request: UninstallRequest): Promise<UninstallResult>
  onDuplicatesProgress(callback: (progress: DuplicatesProgress) => void): () => void
  /** Native folder picker; null when cancelled. */
  pickFolder(): Promise<string | null>
  /** Windows only: restarts the app with administrator rights. Resolves false if refused/unavailable. */
  relaunchAsAdmin(): Promise<boolean>
}
