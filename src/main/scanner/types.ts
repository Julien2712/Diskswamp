export interface BigFile {
  name: string
  size: number
  mtimeMs: number
}

export interface ScanOptions {
  /** Files at least this large are tracked individually; smaller ones are only aggregated. */
  bigFileBytes: number
  /** Use allocated size (blocks) instead of logical size. Not available on Windows. */
  sizeOnDisk: boolean
}

/** Result of scanning ONE directory (non-recursive). */
export interface DirResult {
  id: number
  /** Names of immediate subdirectories (symlinks/junctions excluded). */
  subdirs: string[]
  bigFiles: BigFile[]
  smallBytes: number
  smallCount: number
  /** Total number of regular files in this directory. */
  fileCount: number
  /** Total bytes of regular files in this directory. */
  totalBytes: number
  /** Files that could not be stat'ed. */
  skippedFiles: number
  /** Error code when the directory itself could not be read. */
  error?: string
}

export interface WorkerRequest {
  type: 'batch'
  batchId: number
  options: ScanOptions
  dirs: { id: number; path: string }[]
}

export interface WorkerResponse {
  type: 'batchResult'
  batchId: number
  results: DirResult[]
}
