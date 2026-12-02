import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { InlineExecutor } from '../src/main/scanner/executor'
import { ScanManager } from '../src/main/scanner/scan-manager'
import { buildSnapshot, compareSnapshots, KEEP_PER_ROOT, SnapshotStore, type Snapshot } from '../src/main/snapshots/snapshots'

const MB = 1024 * 1024
let root: string
let work: string

async function put(rel: string, bytes: number): Promise<void> {
  const path = join(root, rel)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, Buffer.alloc(bytes, 1))
}

async function scan(): Promise<Snapshot> {
  const manager = new ScanManager({ createExecutor: () => new InlineExecutor(), concurrency: 2 })
  const active = manager.start(root)
  await active.done
  return buildSnapshot(active.store, Date.now())
}

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'disksweep-snap-'))
  root = join(work, 'tree')
})

afterAll(async () => rm(work, { recursive: true, force: true }))

describe('snapshots and comparison', () => {
  let before: Snapshot
  let after: Snapshot

  beforeAll(async () => {
    await put('games/big/data.bin', 10 * MB)
    await put('docs/a.bin', 3 * MB)
    await put('tiny/x.txt', 100)
    await put('old/y.bin', 4 * MB)
    before = await scan()
    await put('games/big/data2.bin', 20 * MB) // grows a deep folder
    await put('fresh/z.bin', 5 * MB) // new folder
    await rm(join(root, 'old'), { recursive: true }) // removed folder
    after = await scan()
  })

  it('keeps folders above the threshold, with the root', () => {
    const keys = before.dirs.map(([k]) => k).sort()
    expect(keys).toEqual(['', 'docs', 'games', 'games/big', 'old'])
    expect(before.totalBytes).toBe(17 * MB + 100)
  })

  it('points at the responsible folder, not at every parent', () => {
    const result = compareSnapshots(before, after)
    const byName = Object.fromEntries(result.changes.map((c) => [c.name, c]))
    expect(byName['big']).toMatchObject({ status: 'grown', delta: 20 * MB })
    expect(byName['games']).toBeUndefined() // explained by games/big
    expect(byName['fresh']).toMatchObject({ status: 'new', delta: 5 * MB })
    expect(byName['old']).toMatchObject({ status: 'removed', delta: -4 * MB })
    expect(byName['docs']).toBeUndefined() // unchanged
    expect(result.totalDelta).toBe(after.totalBytes - before.totalBytes)
    expect(result.changes[0]?.name).toBe('big') // biggest change first
    expect(result.changes[0]?.path).toBe(join(root, 'games', 'big'))
  })

  it('stores, lists, loads and prunes snapshots, and refuses odd ids', async () => {
    const store = new SnapshotStore(join(work, 'store'))
    for (let i = 0; i < KEEP_PER_ROOT + 2; i++) await store.save({ ...before, id: `${before.id.split('-')[0]}-${1000 + i}`, takenAt: 1000 + i })
    const list = await store.list(root)
    expect(list).toHaveLength(KEEP_PER_ROOT)
    expect(list[0]?.takenAt).toBe(1000 + KEEP_PER_ROOT + 1) // newest first
    expect((await store.load(list[0]?.id ?? ''))?.dirs.length).toBe(before.dirs.length)
    expect(await store.load('../../etc/passwd')).toBeNull()
    expect(await store.list(join(work, 'other-root'))).toEqual([])
  })
})
