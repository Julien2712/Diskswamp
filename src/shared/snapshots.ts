export interface SnapshotMeta {
  id: string
  rootPath: string
  takenAt: number
  totalBytes: number
  files: number
}

export type ChangeStatus = 'new' | 'grown' | 'shrunk' | 'removed'

export interface ChangeEntry {
  /** Absolute path in the current scan's root. */
  path: string
  name: string
  before: number
  after: number
  delta: number
  status: ChangeStatus
}

export interface CompareResult {
  rootPath: string
  previous: SnapshotMeta
  currentTotal: number
  totalDelta: number
  /** Folders that account for the change, biggest absolute change first. */
  changes: ChangeEntry[]
}

export interface SnapshotsListRequest {
  scanId: number
}

export interface SnapshotsCompareRequest {
  scanId: number
  snapshotId: string
}

export interface SnapshotDeleteRequest {
  snapshotId: string
}
