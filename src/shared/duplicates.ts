export interface DuplicateFile {
  path: string
  mtimeMs: number
}

export interface DuplicateGroup {
  /** Stable id for React keys: the content hash. */
  id: string
  /** Size of each copy, in bytes. */
  size: number
  /** At least two files with identical content. */
  files: DuplicateFile[]
}

export type DuplicatesPhase = 'listing' | 'sizes' | 'partial' | 'full'

export interface DuplicatesProgress {
  scanId: number
  phase: DuplicatesPhase
  /** Files processed / to process in the current phase. */
  done: number
  total: number
  bytesHashed: number
}

export interface DuplicatesResult {
  scanId: number
  cancelled: boolean
  groups: DuplicateGroup[]
  /** Bytes freed by keeping one copy of each group. */
  wastedBytes: number
  /** Files that were considered (same size as another file). */
  candidates: number
  /** Files that could not be read (moved, locked, no permission). */
  unreadable: number
}

export interface DuplicatesRequest {
  scanId: number
}
