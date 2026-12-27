export const CATEGORY_IDS = [
  'games', 'apps', 'office', 'pictures', 'videos', 'music', 'dev', 'archives', 'caches', 'system', 'other'
] as const
export type CategoryId = (typeof CATEGORY_IDS)[number]

export interface CategoryItem {
  path: string
  name: string
  kind: 'file' | 'dir'
  size: number
  /** Files inside (folders) or 1. */
  items: number
  mtimeMs: number | null
  /** Game platform (Steam, Riot Games…), when known. */
  platform?: string
}

export interface CategorySummary {
  id: CategoryId
  size: number
  /** Number of files and folders listed + aggregated, for display only. */
  itemCount: number
  /** Largest first, capped. */
  items: CategoryItem[]
}

export interface CategoriesRequest {
  scanId: number
}

export interface CategoriesResult {
  rootPath: string
  totalSize: number
  /** Sorted by size, largest first; empty categories omitted. */
  categories: CategorySummary[]
}
