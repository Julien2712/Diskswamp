import type { CategoryId } from '@shared/categories'

/** One colour per category, the same everywhere it appears. */
export const CATEGORY_COLORS: Record<CategoryId, string> = {
  games: '#8b5cf6',
  apps: '#3b82f6',
  office: '#0ea5e9',
  pictures: '#ec4899',
  videos: '#f97316',
  music: '#14b8a6',
  dev: '#22c55e',
  archives: '#eab308',
  caches: '#94a3b8',
  system: '#64748b',
  other: '#a8a29e'
}
