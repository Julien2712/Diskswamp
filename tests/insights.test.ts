import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { expandTemplate } from '../src/main/insights/caches-catalog'
import { computeInsights, DEFAULT_LIMITS, findByPattern, walkUserFolders, type InsightsOptions } from '../src/main/insights/insights'
import { InlineExecutor } from '../src/main/scanner/executor'
import { ScanManager } from '../src/main/scanner/scan-manager'
import { TreeStore } from '../src/main/scanner/tree-store'

const MB = 1024 * 1024
const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 1)
let root: string
let home: string
let store: TreeStore

async function put(rel: string, bytes: number, ageDays = 1): Promise<void> {
  const path = join(root, rel)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, Buffer.alloc(bytes, 1))
  const when = new Date(NOW - ageDays * DAY)
  await utimes(path, when, when)
}

const options = (over: Partial<InsightsOptions> = {}): InsightsOptions => ({
  platform: 'linux', homeDir: home, env: {}, now: NOW, ...DEFAULT_LIMITS, ...over
})

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'disksweep-ins-'))
  home = join(root, 'home', 'u')
  await put('home/u/.cache/pip/wheel.whl', 3 * MB)
  await put('home/u/.cache/other/blob', 2 * MB)
  await put('home/u/.npm/_cacache/content', 4 * MB)
  await put('home/u/.var/app/org.a/cache/c1', 1 * MB + 5)
  await put('home/u/.var/app/org.b/cache/c2', 2 * MB)
  await put('home/u/Downloads/old.iso', 5 * MB, 400)
  await put('home/u/Downloads/sub/old2.bin', 3 * MB, 200)
  await put('home/u/Downloads/new.zip', 2 * MB, 10)
  await put('home/u/Downloads/small-old.txt', 100, 900)
  await put('proj/node_modules/foo/index.js', 5 * MB)
  await put('proj/node_modules/foo/node_modules/bar/x.js', 2 * MB)
  await put('proj/src/__pycache__/a.pyc', 1.5 * MB)
  await put('proj/src/main.py', 10)
  await put('videos/film.mkv', 8 * MB)
  await put('forgot/old-film.mkv', 4 * MB, 500)
  await put('forgot2/recent.mkv', 4 * MB, 20)
  await put('forgot2/tiny-old.txt', 10, 900)
  await put('forgot/Program Files/App/old.dll', 4 * MB, 800)
  const manager = new ScanManager({ createExecutor: () => new InlineExecutor(), concurrency: 2 })
  const scan = manager.start(root)
  await scan.done
  store = scan.store
})

afterAll(async () => rm(root, { recursive: true, force: true }))

describe('known caches', () => {
  it('finds catalog entries and sizes them', () => {
    const { caches } = computeInsights(store, options())
    const byId = Object.fromEntries(caches.map((c) => [c.id, c]))
    expect(byId['npm']).toMatchObject({ risk: 'safe', size: 4 * MB })
    expect(byId['npm']?.items[0]?.path).toBe(join(home, '.npm', '_cacache'))
  })

  it('does not count a nested entry twice (pip inside ~/.cache)', () => {
    const { caches, cachesTotal } = computeInsights(store, options())
    const linuxCache = caches.find((c) => c.id === 'linuxCache')
    expect(linuxCache?.size).toBe(5 * MB) // includes pip's 3 MB once
    expect(caches.find((c) => c.id === 'pip')).toBeUndefined()
    expect(cachesTotal).toBe(caches.reduce((s, c) => s + c.size, 0))
  })

  it('expands * wildcards (one entry per matching folder)', () => {
    const flatpak = computeInsights(store, options()).caches.find((c) => c.id === 'flatpak')
    expect(flatpak?.items.map((i) => i.size).sort()).toEqual([1 * MB + 5, 2 * MB].sort())
  })

  it('reports nothing for caches outside the scanned area', () => {
    const subStore = store // scan root is `root`; catalog paths for another home are simply absent
    const { caches } = computeInsights(subStore, options({ homeDir: join(root, 'nobody') }))
    expect(caches).toEqual([])
  })
})

describe('developer folders', () => {
  it('lists node_modules / __pycache__ and folds nested ones into the outermost', () => {
    const { devFolders, devFoldersTotal } = computeInsights(store, options())
    expect(devFolders.map((d) => d.name)).toEqual(['node_modules', '__pycache__'])
    expect(devFolders[0]?.size).toBe(7 * MB) // includes the nested node_modules
    expect(devFoldersTotal).toBe(7 * MB + 1.5 * MB)
  })
})

describe('old downloads', () => {
  it('lists only big files older than the threshold, largest first', () => {
    const { downloads } = computeInsights(store, options())
    expect(downloads.found).toBe(true)
    expect(downloads.oldFiles.map((f) => f.name)).toEqual(['old.iso', 'old2.bin'])
    expect(downloads.oldTotalSize).toBe(8 * MB)
    expect(downloads.oldFiles[0]?.path).toBe(join(home, 'Downloads', 'old.iso'))
    expect(downloads.totalSize).toBe(5 * MB + 3 * MB + 2 * MB + 100)
  })

  it('honours the threshold', () => {
    const { downloads } = computeInsights(store, options({ oldDownloadDays: 365 }))
    expect(downloads.oldFiles.map((f) => f.name)).toEqual(['old.iso'])
  })

  it('handles a missing Downloads folder', () => {
    expect(computeInsights(store, options({ homeDir: join(root, 'nobody') })).downloads).toMatchObject({ found: false, oldFiles: [] })
  })
})

describe('biggest files and heaviest folders', () => {
  it('lists the biggest files with their modification time', () => {
    const { biggestFiles } = computeInsights(store, options())
    expect(biggestFiles[0]).toMatchObject({ name: 'film.mkv', size: 8 * MB })
    expect(biggestFiles[0]?.mtimeMs).toBeGreaterThan(0)
  })

  it('ranks folders by the bytes held directly inside them', () => {
    const { heaviestFolders } = computeInsights(store, options())
    expect(heaviestFolders[0]).toMatchObject({ name: 'videos', size: 8 * MB })
    // `proj` itself only holds a 10-byte file: its weight is in sub-folders, so it is not listed.
    expect(heaviestFolders.some((f) => f.name === 'proj')).toBe(false)
  })
})

describe('deleted folders are ignored', () => {
  it('after removal, insights no longer see them', () => {
    const node = findByPattern(store, join(root, 'proj'), false)[0]
    expect(node).toBeDefined()
    // Use a throw-away copy of the numbers: remove node_modules from the live store.
    const nm = findByPattern(store, join(root, 'proj', 'node_modules'), false)[0]
    store.removeDir(nm?.id ?? -1)
    const { devFolders } = computeInsights(store, options())
    expect(devFolders.map((d) => d.name)).toEqual(['__pycache__'])
  })
})

describe('expandTemplate', () => {
  const win = { platform: 'win32' as const, homeDir: 'C:\\Users\\Julien', env: { LOCALAPPDATA: 'C:\\Users\\Julien\\AppData\\Local', SYSTEMDRIVE: 'C:' } }
  it('resolves variables and home on Windows', () => {
    expect(expandTemplate('%LOCALAPPDATA%\\npm-cache', win)).toBe('C:\\Users\\Julien\\AppData\\Local\\npm-cache')
    expect(expandTemplate('%SYSTEMDRIVE%\\Windows.old', win)).toBe('C:\\Windows.old')
    expect(expandTemplate('~/.gradle/caches', win)).toBe('C:\\Users\\Julien\\.gradle\\caches')
  })
  it('returns null when a variable is unknown', () => {
    expect(expandTemplate('%APPDATA%\\Code\\Cache', win)).toBeNull()
  })
  it('keeps POSIX paths', () => {
    expect(expandTemplate('~/.cache/pip', { platform: 'linux', homeDir: '/home/u', env: {} })).toBe('/home/u/.cache/pip')
  })
})

describe('forgotten big files', () => {
  it('reports big old files outside program and system folders', () => {
    const { forgotten } = computeInsights(store, options({ forgottenMinBytes: 3 * MB, forgottenDays: 365 }))
    expect(forgotten.files.map((f) => f.name)).toEqual(['old.iso', 'old-film.mkv'])
    expect(forgotten.total).toBe(9 * MB)
  })
})

describe('walkUserFolders', () => {
  const visited = (rootPath: string, tree: Record<string, string[]>): string[] => {
    const s = new TreeStore(rootPath)
    const add = (id: number, key: string): void => {
      const subdirs = tree[key] ?? []
      const ids = s.applyResult({ id, subdirs, bigFiles: [], smallBytes: 0, smallCount: 0, fileCount: 0, totalBytes: 0, skippedFiles: 0 })
      ids.forEach((childId, i) => add(childId, subdirs[i] as string))
    }
    add(0, '')
    const names: string[] = []
    walkUserFolders(s, (node) => names.push(node.name))
    return names.sort()
  }

  it('skips system and program folders with everything below them', () => {
    expect(visited('/', { '': ['usr', 'home', 'Windows'], usr: ['share'], home: ['u'], u: ['AppData', 'Movies'], AppData: ['Local'] }))
      .toEqual(['/', 'Movies', 'home', 'u'])
  })

  it('judges folders below the scan root, not above it', () => {
    // A scan rooted inside AppData/Temp must not treat everything as system content.
    expect(visited('/x/AppData/Local/Temp/scan', { '': ['films'], films: ['usr'] })).toEqual(['/x/AppData/Local/Temp/scan', 'films', 'usr'])
  })
})
