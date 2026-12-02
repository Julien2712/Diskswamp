import { join, sep } from 'node:path'
import type { CacheInsight, DownloadsInsight, ForgottenInsight, InsightItem, InsightsResult } from '@shared/insights'
import type { DirNode, TreeStore } from '../scanner/tree-store'
import { CACHE_CATALOG, DEV_FOLDER_NAMES, expandTemplate, type ExpandContext } from './caches-catalog'

export interface InsightsOptions extends ExpandContext {
  /** Current time, ms. Injected for tests. */
  now: number
  /** Downloads older than this many days are reported. */
  oldDownloadDays: number
  topFiles: number
  topFolders: number
  /** Files at least this big, untouched for `forgottenDays`, are reported as forgotten. */
  forgottenMinBytes: number
  forgottenDays: number
}

export const DEFAULT_LIMITS = {
  oldDownloadDays: 180, topFiles: 50, topFolders: 30, forgottenMinBytes: 100 * 1024 * 1024, forgottenDays: 365
}
const DAY_MS = 86_400_000
const MIN_FOLDER_BYTES = 1024 * 1024

function dirItem(store: TreeStore, node: DirNode, size = node.size): InsightItem {
  return { path: store.getPath(node.id), name: node.name, kind: 'dir', size, items: node.files, mtimeMs: null }
}

function sameName(a: string, b: string, ci: boolean): boolean {
  return ci ? a.toLowerCase() === b.toLowerCase() : a === b
}

/** Folders matching an absolute pattern whose segments may be `*`. Only searches inside the scan. */
export function findByPattern(store: TreeStore, rawPattern: string, caseInsensitive: boolean): DirNode[] {
  // Templates may use either separator: compare in the host's own.
  const pattern = rawPattern.replace(/[\\/]+/g, sep)
  const root = store.rootPath.replace(/[\\/]+$/, '')
  const normalizedRoot = caseInsensitive ? root.toLowerCase() : root
  const normalizedPattern = caseInsensitive ? pattern.toLowerCase() : pattern
  if (normalizedPattern !== normalizedRoot && !normalizedPattern.startsWith(normalizedRoot + sep) && !(root === '' && pattern.startsWith(sep))) return []

  const rel = pattern.slice(root.length).split(/[\\/]+/).filter((p) => p.length > 0)
  let level: DirNode[] = [store.nodes[store.rootId] as DirNode]
  for (const part of rel) {
    const next: DirNode[] = []
    for (const node of level) {
      for (const id of node.childIds) {
        const child = store.nodes[id]
        if (child && !child.removed && (part === '*' || sameName(child.name, part, caseInsensitive))) next.push(child)
      }
    }
    level = next
    if (level.length === 0) break
  }
  return rel.length === 0 ? [] : level
}

export function findCaches(store: TreeStore, options: ExpandContext): CacheInsight[] {
  const ci = options.platform === 'win32'
  const found: CacheInsight[] = []
  for (const def of CACHE_CATALOG) {
    const templates = def.paths[options.platform] ?? []
    const seen = new Set<number>()
    const items: InsightItem[] = []
    for (const template of templates) {
      const absolute = expandTemplate(template, options)
      if (!absolute) continue
      for (const node of findByPattern(store, absolute, ci)) {
        if (seen.has(node.id) || node.size <= 0) continue
        seen.add(node.id)
        items.push(dirItem(store, node))
      }
    }
    if (items.length === 0) continue
    items.sort((a, b) => b.size - a.size)
    found.push({ id: def.id, risk: def.risk, size: items.reduce((s, i) => s + i.size, 0), items })
  }

  // An entry fully contained in another (e.g. ~/.cache/pip inside ~/.cache) must not be counted twice.
  const prefixes = found.flatMap((c) => c.items.map((i) => ({ id: c.id, path: i.path })))
  const inside = (path: string, parentPath: string): boolean => {
    const a = ci ? path.toLowerCase() : path
    const b = ci ? parentPath.toLowerCase() : parentPath
    return a !== b && a.startsWith(b.endsWith(sep) ? b : b + sep)
  }
  const deduped = found
    .map((c) => {
      const items = c.items.filter((i) => !prefixes.some((p) => p.id !== c.id && inside(i.path, p.path)))
      return { ...c, items, size: items.reduce((s, i) => s + i.size, 0) }
    })
    .filter((c) => c.items.length > 0)
  return deduped.sort((a, b) => b.size - a.size)
}

/** Folders with the most bytes in the files directly inside them (where heavy content actually lives). */
export function heaviestFolders(store: TreeStore, limit: number): InsightItem[] {
  const own: { node: DirNode; size: number }[] = []
  for (const node of store.nodes) {
    if (node.removed || !node.scanned) continue
    let childrenSize = 0
    for (const id of node.childIds) childrenSize += store.nodes[id]?.size ?? 0
    const size = node.size - childrenSize
    if (size >= MIN_FOLDER_BYTES) own.push({ node, size })
  }
  own.sort((a, b) => b.size - a.size)
  return own.slice(0, limit).map(({ node, size }) => ({
    ...dirItem(store, node, size),
    items: node.smallCount + node.bigFiles.length
  }))
}

/** node_modules, __pycache__... anywhere in the scan; nested matches are folded into their outermost parent. */
export function findDevFolders(store: TreeStore, limit: number): { items: InsightItem[]; total: number } {
  const names = new Set(DEV_FOLDER_NAMES.map((n) => n.toLowerCase()))
  const matches: DirNode[] = []
  const stack = [store.rootId]
  while (stack.length > 0) {
    const node = store.nodes[stack.pop() as number]
    if (!node || node.removed) continue
    for (const id of node.childIds) {
      const child = store.nodes[id]
      if (!child || child.removed) continue
      if (names.has(child.name.toLowerCase())) matches.push(child)
      else stack.push(id)
    }
  }
  matches.sort((a, b) => b.size - a.size)
  const total = matches.reduce((s, n) => s + n.size, 0)
  return { items: matches.slice(0, limit).map((n) => dirItem(store, n)), total }
}

export function findOldDownloads(store: TreeStore, options: InsightsOptions): DownloadsInsight {
  const downloadsPath = join(options.homeDir, 'Downloads')
  const resolved = store.resolve(downloadsPath, options.platform === 'win32')
  const empty: DownloadsInsight = {
    found: false, path: null, totalSize: 0, thresholdDays: options.oldDownloadDays, oldFiles: [], oldTotalSize: 0
  }
  if (!resolved || resolved.kind !== 'dir') return empty

  const limit = options.now - options.oldDownloadDays * DAY_MS
  const old: InsightItem[] = []
  const stack = [resolved.nodeId]
  while (stack.length > 0) {
    const node = store.nodes[stack.pop() as number]
    if (!node || node.removed) continue
    for (const file of node.bigFiles) {
      if (file.mtimeMs > 0 && file.mtimeMs < limit) {
        old.push({ path: join(store.getPath(node.id), file.name), name: file.name, kind: 'file', size: file.size, items: 1, mtimeMs: file.mtimeMs })
      }
    }
    stack.push(...node.childIds)
  }
  old.sort((a, b) => b.size - a.size)
  return {
    found: true,
    path: downloadsPath,
    totalSize: resolved.size,
    thresholdDays: options.oldDownloadDays,
    oldFiles: old.slice(0, options.topFiles),
    oldTotalSize: old.reduce((s, f) => s + f.size, 0)
  }
}

/** Places where a big, old file is not "forgotten" but part of the system or of an installed program. */
const NOT_USER_CONTENT = [
  /\/windows(\/|$)/, /\/program files( \(x86\))?(\/|$)/, /\/programdata(\/|$)/, /\/appdata(\/|$)/, /\/steamapps(\/|$)/,
  /\/\$recycle\.bin(\/|$)/, /\/system volume information(\/|$)/, /\/node_modules(\/|$)/, /\/\.git(\/|$)/,
  /^\/(usr|var|opt|snap|lib|lib64|bin|sbin|boot|etc|proc|sys|system|library|applications)(\/|$)/
]
const SYSTEM_FILE_NAMES = new Set(['pagefile.sys', 'hiberfil.sys', 'swapfile.sys'])

/**
 * True when `path` looks like the user's own content. System and program folders are recognised by
 * their position *below the scan root*, so scanning a folder that merely sits under e.g. a temp or
 * AppData directory is not wrongly treated as system content.
 */
export function isUserContent(path: string, name: string, rootPath = ''): boolean {
  if (SYSTEM_FILE_NAMES.has(name.toLowerCase())) return false
  const normalize = (p: string): string => p.replace(/\\/g, '/').replace(/^[a-z]:/i, '').replace(/\/+$/, '').toLowerCase()
  const root = normalize(rootPath)
  let relative = normalize(path)
  if (root && (relative === root || relative.startsWith(root + '/'))) relative = relative.slice(root.length)
  if (!relative.startsWith('/')) relative = '/' + relative
  return !NOT_USER_CONTENT.some((pattern) => pattern.test(relative))
}

export function findForgottenFiles(store: TreeStore, options: InsightsOptions): ForgottenInsight {
  const limit = options.now - options.forgottenDays * DAY_MS
  const found: InsightItem[] = []
  const stack = [store.rootId]
  while (stack.length > 0) {
    const node = store.nodes[stack.pop() as number]
    if (!node || node.removed) continue
    for (const file of node.bigFiles) {
      if (file.size < options.forgottenMinBytes || file.mtimeMs <= 0 || file.mtimeMs >= limit) continue
      const path = join(store.getPath(node.id), file.name)
      if (!isUserContent(path, file.name, store.rootPath)) continue
      found.push({ path, name: file.name, kind: 'file', size: file.size, items: 1, mtimeMs: file.mtimeMs })
    }
    stack.push(...node.childIds)
  }
  found.sort((a, b) => b.size - a.size)
  return {
    thresholdDays: options.forgottenDays,
    minBytes: options.forgottenMinBytes,
    files: found.slice(0, options.topFiles),
    total: found.reduce((s, f) => s + f.size, 0)
  }
}

export function computeInsights(store: TreeStore, options: InsightsOptions): InsightsResult {
  const caches = findCaches(store, options)
  const dev = findDevFolders(store, options.topFolders)
  return {
    rootPath: store.rootPath,
    totalSize: store.nodes[store.rootId]?.size ?? 0,
    biggestFiles: store.getTopFiles(options.topFiles).map((f) => ({
      path: f.path, name: f.name, kind: 'file' as const, size: f.size, items: 1, mtimeMs: f.mtimeMs
    })),
    heaviestFolders: heaviestFolders(store, options.topFolders),
    caches,
    cachesTotal: caches.reduce((s, c) => s + c.size, 0),
    devFolders: dev.items,
    devFoldersTotal: dev.total,
    downloads: findOldDownloads(store, options),
    forgotten: findForgottenFiles(store, options)
  }
}
