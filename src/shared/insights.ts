export interface InsightItem {
  path: string
  name: string
  kind: 'file' | 'dir'
  /** Bytes. For folders in "heaviest folders": bytes of the files directly inside. */
  size: number
  /** Files inside (folders) or 1. */
  items: number
  /** Last modification, ms since epoch, when known (big files only). */
  mtimeMs: number | null
}

export type CacheRisk = 'safe' | 'caution'

export interface CacheInsight {
  /** Catalog id; names and descriptions come from translations. */
  id: string
  /** `safe`: regenerated automatically. `caution`: re-downloadable but may take time/bandwidth. */
  risk: CacheRisk
  size: number
  items: InsightItem[]
}

export interface DownloadsInsight {
  found: boolean
  path: string | null
  totalSize: number
  thresholdDays: number
  /** Big files untouched for longer than the threshold, largest first. */
  oldFiles: InsightItem[]
  oldTotalSize: number
}

export interface ForgottenInsight {
  thresholdDays: number
  minBytes: number
  /** Big files nobody modified for a long time, outside system and program folders. Largest first. */
  files: InsightItem[]
  total: number
}

export interface InsightsResult {
  rootPath: string
  totalSize: number
  biggestFiles: InsightItem[]
  heaviestFolders: InsightItem[]
  caches: CacheInsight[]
  cachesTotal: number
  devFolders: InsightItem[]
  devFoldersTotal: number
  downloads: DownloadsInsight
  forgotten: ForgottenInsight
}

export interface InsightsRequest {
  scanId: number
}
