import { link, mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { DuplicateGroup } from '../src/shared/duplicates'
import { collectCandidates, findDuplicates } from '../src/main/duplicates/duplicates'
import { InlineExecutor } from '../src/main/scanner/executor'
import { ScanManager } from '../src/main/scanner/scan-manager'
import type { TreeStore } from '../src/main/scanner/tree-store'
import { pickKeep, selectAllButOne, selectedBytes, withoutPaths, wouldDeleteAll } from '../src/renderer/src/lib/duplicates'

const MB = 1024 * 1024
let root: string
let store: TreeStore

async function put(rel: string, content: Buffer, mtime?: number): Promise<void> {
  const path = join(root, rel)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, content)
  if (mtime) await utimes(path, new Date(mtime), new Date(mtime))
}

const filled = (bytes: number, byte: number): Buffer => Buffer.alloc(bytes, byte)

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'disksweep-dup-'))
  await put('a/photo.bin', filled(2 * MB, 1), Date.UTC(2020, 0, 1))
  await put('b/photo-copy.bin', filled(2 * MB, 1), Date.UTC(2022, 0, 1))
  await put('c/photo-copy2.bin', filled(2 * MB, 1), Date.UTC(2024, 0, 1))
  // Same size, different content (differs only in the middle, so the sampled hash must notice).
  const near = filled(3 * MB, 7)
  const other = filled(3 * MB, 7)
  other[1.5 * MB] = 9
  await put('a/near1.bin', near)
  await put('b/near2.bin', other)
  // Unique size.
  await put('a/unique.bin', filled(2 * MB + 5, 3))
  // Same content but below the minimum size.
  await put('a/tiny1.bin', filled(10, 5))
  await put('b/tiny2.bin', filled(10, 5))
  // Hard link: same data, removing it frees nothing.
  await put('a/linked.bin', filled(4 * MB, 8))
  await link(join(root, 'a/linked.bin'), join(root, 'b/linked-hardlink.bin'))
  // System-ish location is ignored.
  await put('Program Files/app/lib1.bin', filled(2 * MB, 1))
  const scan = new ScanManager({ createExecutor: () => new InlineExecutor(), concurrency: 2 }).start(root)
  await scan.done
  store = scan.store
})

afterAll(async () => rm(root, { recursive: true, force: true }))

describe('findDuplicates', () => {
  it('finds identical files and ignores look-alikes, tiny files, hard links and program folders', async () => {
    const candidates = collectCandidates(store, MB)
    expect(candidates.some((c) => c.path.includes('Program Files'))).toBe(false)
    const result = await findDuplicates(candidates, { minBytes: MB, sampleBytes: 64 * 1024 })
    expect(result.cancelled).toBe(false)
    expect(result.groups).toHaveLength(1)
    const group = result.groups[0] as DuplicateGroup
    expect(group.size).toBe(2 * MB)
    expect(group.files.map((f) => f.path.split(/[\\/]/).pop()).sort()).toEqual(['photo-copy.bin', 'photo-copy2.bin', 'photo.bin'])
    expect(result.wastedBytes).toBe(4 * MB)
  })

  it('can be cancelled', async () => {
    const result = await findDuplicates(collectCandidates(store, MB), { minBytes: MB, sampleBytes: 1024, isCancelled: () => true })
    expect(result.cancelled).toBe(true)
    expect(result.groups).toEqual([])
  })
})

describe('keep-one selection', () => {
  const group: DuplicateGroup = {
    id: 'x', size: 100,
    files: [{ path: '/long/path/new', mtimeMs: 300 }, { path: '/a/old', mtimeMs: 100 }, { path: '/b/mid', mtimeMs: 200 }]
  }

  it('picks the copy to keep per strategy', () => {
    expect(pickKeep(group, 'oldest')).toBe('/a/old')
    expect(pickKeep(group, 'newest')).toBe('/long/path/new')
    expect(pickKeep(group, 'shortest-path')).toBe('/a/old')
  })

  it('selects all but one per group and never everything', () => {
    const selected = selectAllButOne([group], 'oldest')
    expect([...selected].sort()).toEqual(['/b/mid', '/long/path/new'])
    expect(selectedBytes([group], selected)).toBe(200)
    expect(wouldDeleteAll(group, selected, '/a/old')).toBe(true)
    expect(wouldDeleteAll(group, new Set(['/b/mid']), '/long/path/new')).toBe(false)
  })

  it('drops deleted files and groups reduced to one file', () => {
    expect(withoutPaths([group], new Set(['/b/mid']))).toHaveLength(1)
    expect(withoutPaths([group], new Set(['/b/mid', '/a/old']))).toHaveLength(0)
  })
})
