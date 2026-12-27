export type ScanStatus = 'running' | 'done' | 'cancelled' | 'error'

export interface ScanProgress {
  scanId: number
  filesScanned: number
  dirsScanned: number
  bytesScanned: number
  /** Entries that could not be read (permissions, vanished files...). */
  skipped: number
  /** Directories waiting to be scanned. */
  queued: number
  currentPath: string
  elapsedMs: number
}

export interface SkippedEntry {
  path: string
  /** Node error code (EPERM, EACCES, ENOENT...). */
  code: string
}

export type ScanMode = 'mft' | 'classic'
export type FastUnavailableReason = 'not-admin' | 'not-ntfs' | 'error'

export interface ScanSummary {
  scanId: number
  /** `mft` = fast NTFS Master File Table read, `classic` = directory walk. */
  mode: ScanMode
  /** Why the fast mode was not used on a platform/drive where it exists. */
  fastUnavailable?: FastUnavailableReason
  fastMessage?: string
  rootPath: string
  rootNodeId: number
  status: ScanStatus
  totalBytes: number
  files: number
  dirs: number
  skipped: number
  /** First skipped entries, for display. */
  skippedSample: SkippedEntry[]
  elapsedMs: number
  /** When the scan ended (ms since epoch). */
  finishedAt: number
  errorMessage?: string
}

export type EntryKind = 'dir' | 'file' | 'small'

/** One row of the explorer: a folder, a big file, or the bucket of small files of a folder. */
export interface TreeEntry {
  kind: EntryKind
  /** Node id for folders, null otherwise. */
  nodeId: number | null
  name: string
  /** Absolute path (for `small`, the path of the containing folder). */
  path: string
  size: number
  /** Recursive file count for folders, file count for `small`, 1 for a file. */
  items: number
  mtimeMs: number | null
  hasChildren: boolean
}

export interface ChildrenRequest {
  scanId: number
  nodeId: number
  limit?: number
}

export interface ChildrenResult {
  entries: TreeEntry[]
  totalEntries: number
  nodeSize: number
}

export interface StartScanResult {
  scanId: number
  rootNodeId: number
  rootPath: string
}

export interface PathSegment {
  nodeId: number
  name: string
}

export interface NodePathRequest {
  scanId: number
  nodeId: number
}

export type DeleteErrorCode = 'NOT_IN_SCAN' | 'PROTECTED' | 'SCAN_RUNNING' | 'CHANGED' | 'FAILED'

export interface DeleteRequest {
  scanId: number
  paths: string[]
  /** false (default) = recycle bin / trash, true = irreversible. */
  permanent: boolean
}

export interface DeleteResult {
  path: string
  ok: boolean
  freedBytes: number
  freedFiles: number
  error?: { code: DeleteErrorCode; message?: string }
}

export interface PathRequest {
  scanId: number
  path: string
}

/** A folder with its visible descendants, for the nested treemap. Entries too small to draw are left out. */
export interface TreemapNode extends TreeEntry {
  children?: TreemapNode[]
}

export interface TreemapRequest {
  scanId: number
  nodeId: number
}

export interface TreemapResult {
  nodeSize: number
  children: TreemapNode[]
}

export interface SearchRequest {
  scanId: number
  query: string
  limit?: number
}

export interface SearchHit extends TreeEntry {
  /** Folder to open to see the item: itself for a folder, its parent for a file. */
  openNodeId: number
}

export interface SearchResult {
  /** Largest matches first, capped by the request's limit. */
  hits: SearchHit[]
  total: number
}

/** A finished scan reopened from disk when the app starts. */
export interface RestoredScan {
  scan: StartScanResult
  summary: ScanSummary
}
