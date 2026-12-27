import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ScanSummary } from '../src/shared/scan'
import { cachedByTree } from '../src/main/analysis-cache'
import { LastScanFile } from '../src/main/persist/last-scan'
import { toColumns } from '../src/main/scanner/columns'
import type { ActiveScan } from '../src/main/scanner/scan-manager'
import { TreeStore } from '../src/main/scanner/tree-store'

const MB = 1024 * 1024
let dir: string
beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'disksweep-last-')) })
afterAll(() => rm(dir, { recursive: true, force: true }))

/** root ─ films (film é.mkv 40 MB, small 1 MB) ─ été (b.mkv 10 MB) ; root ─ docs (small 2 MB) */
function sample(): TreeStore {
  const s = new TreeStore('/data')
  s.applyResult({ id: 0, subdirs: ['films', 'docs'], bigFiles: [], smallBytes: 5, smallCount: 1, fileCount: 1, totalBytes: 5, skippedFiles: 0 })
  s.applyResult({ id: 1, subdirs: ['été'], bigFiles: [{ name: 'film é.mkv', size: 40 * MB, mtimeMs: 123 }], smallBytes: MB, smallCount: 3, fileCount: 4, totalBytes: 41 * MB, skippedFiles: 0 })
  s.applyResult({ id: 2, subdirs: [], bigFiles: [], smallBytes: 2 * MB, smallCount: 7, fileCount: 7, totalBytes: 2 * MB, skippedFiles: 0 })
  s.applyResult({ id: 3, subdirs: [], bigFiles: [{ name: 'b.mkv', size: 10 * MB, mtimeMs: 456 }], smallBytes: 0, smallCount: 0, fileCount: 1, totalBytes: 10 * MB, skippedFiles: 0 })
  return s
}
const summary: ScanSummary = {
  scanId: 1, mode: 'classic', rootPath: '/data', rootNodeId: 0, status: 'done', totalBytes: 53 * MB + 5, files: 13, dirs: 4,
  skipped: 0, skippedSample: [], elapsedMs: 10, finishedAt: 1_700_000_000_000
}
const names = (s: TreeStore, id = 0): string[] => s.getChildren(id).entries.map((e) => `${e.kind}:${e.name}:${e.size}`)

describe('saved scan', () => {
  it('reopens exactly the tree that was saved', async () => {
    const file = new LastScanFile(join(dir, 'a', 'last.bin'))
    const original = sample()
    await file.save(original, summary)
    const loaded = await file.load()
    expect(loaded?.summary).toEqual(summary)
    const store = loaded?.store as TreeStore
    expect(names(store)).toEqual(names(original))
    expect(names(store, 1)).toEqual(names(original, 1))
    expect(store.getTopFiles(5)).toEqual(original.getTopFiles(5))
    expect(store.nodes[0]?.files).toBe(13)
    expect(store.resolve(join('/data', 'films', 'été', 'b.mkv'))).toMatchObject({ kind: 'file', size: 10 * MB })
  })

  it('leaves deleted items out', async () => {
    const file = new LastScanFile(join(dir, 'last2.bin'))
    const s = sample()
    s.removeDir(1)
    await file.save(s, summary)
    const loaded = await file.load()
    expect(names(loaded?.store as TreeStore)).toEqual([`dir:docs:${2 * MB}`, 'small::5'])
    expect(loaded?.summary.totalBytes).toBe(2 * MB + 5)
  })

  it('treats a missing or damaged file as no saved scan', async () => {
    expect(await new LastScanFile(join(dir, 'none.bin')).load()).toBeNull()
    const path = join(dir, 'bad.bin')
    await writeFile(path, 'not a scan')
    expect(await new LastScanFile(path).load()).toBeNull()
  })

  it('refuses to load columns over an existing tree', () => {
    expect(() => sample().loadColumns(toColumns(sample()))).toThrow()
  })
})

describe('search', () => {
  it('finds folders and big files, largest first, ignoring case', () => {
    const r = sample().search('FILM')
    expect(r.total).toBe(2)
    expect(r.hits.map((h) => h.name)).toEqual(['films', 'film é.mkv'])
    expect(r.hits[1]).toMatchObject({ openNodeId: 1, path: join('/data', 'films', 'film é.mkv') })
  })

  it('treats the query as plain text and honours the limit', () => {
    expect(sample().search('.mkv').total).toBe(2)
    expect(sample().search('.*').total).toBe(0)
    expect(sample().search('  ').total).toBe(0)
    expect(sample().search('.mkv', 1)).toMatchObject({ total: 2, hits: [{ name: 'film é.mkv' }] })
  })
})

describe('nested treemap', () => {
  it('returns several levels and drops what is too small to draw', () => {
    const r = sample().getTreemap(0, { depth: 3, minShare: 0.01, perFolder: 10 })
    expect(r.children.map((c) => c.name)).toEqual(['films', 'docs'])
    const films = r.children[0]
    expect(films?.children?.map((c) => c.name)).toEqual(['film é.mkv', 'été', ''])
    expect(films?.children?.[1]?.children?.[0]?.name).toBe('b.mkv')
    expect(sample().getTreemap(0, { depth: 1, minShare: 0, perFolder: 10 }).children[0]?.children).toBeUndefined()
  })
})

describe('cachedByTree', () => {
  it('recomputes only after the tree changed', () => {
    let runs = 0
    const count = cachedByTree(() => ++runs)
    const scan = { store: sample() } as ActiveScan
    expect([count(scan), count(scan)]).toEqual([1, 1])
    scan.store.removeBigFile(1, 'film é.mkv')
    expect(count(scan)).toBe(2)
    expect(count({ store: sample() } as ActiveScan)).toBe(3)
  })
})
