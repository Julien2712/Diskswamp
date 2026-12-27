import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { CategoriesResult, CategoryId } from '../src/shared/categories'
import { categorize, categoryOfFile, categoryOfName } from '../src/main/categories/categorize'
import { InlineExecutor } from '../src/main/scanner/executor'
import { ScanManager } from '../src/main/scanner/scan-manager'
import { TreeStore } from '../src/main/scanner/tree-store'

const MB = 1024 * 1024
let root: string
let result: CategoriesResult

async function put(rel: string, bytes: number): Promise<void> {
  const path = join(root, rel)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, Buffer.alloc(bytes, 1))
}
const size = (id: CategoryId): number => result.categories.find((c) => c.id === id)?.size ?? 0

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'disksweep-cat-'))
  await put('steamapps/common/Cool Game/data.bin', 3 * MB)
  await put('Program Files/Microsoft Office/o.bin', 2 * MB)
  await put('Program Files/Unknown Tool/t.bin', 2 * MB)
  await put('Users/u/Pictures/a.jpg', 2 * MB)
  await put('Users/u/Pictures/readme-ish', 100) // small file → context category
  await put('Users/u/Videos/clip.mp4', 2 * MB)
  await put('Users/u/Documents/report.pdf', 2 * MB)
  await put('Users/u/Downloads/setup.exe', 2 * MB)
  await put('proj/node_modules/pkg/index.js', 2 * MB)
  await put('misc/blob.xyz', 2 * MB)
  const scan = new ScanManager({ createExecutor: () => new InlineExecutor(), concurrency: 1 }).start(root)
  await scan.done
  result = categorize(scan.store)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('categorize', () => {
  it('puts games, office, media, dev and apps in their categories', () => {
    expect(size('games')).toBe(3 * MB)
    expect(size('office')).toBe(4 * MB) // Microsoft Office folder + report.pdf
    expect(size('apps')).toBe(4 * MB) // Unknown Tool + setup.exe
    expect(size('pictures')).toBe(2 * MB + 100)
    expect(size('videos')).toBe(2 * MB)
    expect(size('dev')).toBe(2 * MB)
    expect(size('other')).toBe(2 * MB)
  })

  it('counts every byte exactly once', () => {
    expect(result.categories.reduce((s, c) => s + c.size, 0)).toBe(result.totalSize)
  })

  it('lists each game of a Steam library installed in Program Files', () => {
    const store = new TreeStore('/x')
    const dirs = [['Program Files (x86)'], ['Steam', 'Foo'], ['steamapps', 'bin'], [], ['common'], [], ['Game A', 'Game B'], [], []]
    dirs.forEach((subdirs, id) => {
      const bytes = id >= 7 ? id * MB : id === 5 || id === 3 ? MB : 0
      store.applyResult({ id, subdirs, bigFiles: [], smallBytes: bytes, smallCount: bytes ? 1 : 0, fileCount: bytes ? 1 : 0, totalBytes: bytes, skippedFiles: 0 })
    })
    const r = categorize(store)
    const names = (id: CategoryId): string[] => r.categories.find((c) => c.id === id)?.items.map((i) => i.name) ?? []
    expect(names('games')).toEqual(['Game B', 'Game A'])
    expect(names('apps')).toEqual(['Foo'])
    expect(r.categories.reduce((n, c) => n + c.size, 0)).toBe(r.totalSize)
  })

  it('lists a game as one folder item and sorts categories by size', () => {
    const games = result.categories.find((c) => c.id === 'games')
    expect(games?.items).toHaveLength(1)
    expect(games?.items[0]).toMatchObject({ name: 'Cool Game', kind: 'dir', size: 3 * MB })
    const sizes = result.categories.filter((c) => c.id !== 'other').map((c) => c.size)
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a))
    expect(result.categories.at(-1)?.id).toBe('other')
  })
})

describe('classifiers', () => {
  it('recognises programs by name and files by extension', () => {
    expect(categoryOfName('steam')).toBe('games')
    expect(categoryOfName('microsoft office')).toBe('office')
    expect(categoryOfName('jetbrains')).toBe('dev')
    expect(categoryOfName('some random tool')).toBeNull()
    expect(categoryOfFile('Movie.MKV')).toBe('videos')
    expect(categoryOfFile('pagefile.sys')).toBe('system')
    expect(categoryOfFile('mystery.xyz')).toBeNull()
  })
})
