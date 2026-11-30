import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { InlineExecutor } from '../src/main/scanner/executor'
import { scanDir } from '../src/main/scanner/scan-core'
import { ScanManager } from '../src/main/scanner/scan-manager'
import { TreeStore } from '../src/main/scanner/tree-store'
import type { ScanProgress } from '../src/shared/scan'

const OPTIONS = { bigFileBytes: 1000, sizeOnDisk: false }
let root: string

async function file(path: string, bytes: number): Promise<void> {
  await writeFile(join(root, path), Buffer.alloc(bytes, 1))
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'disksweep-'))
  await mkdir(join(root, 'a/deep'), { recursive: true })
  await mkdir(join(root, 'b'))
  await file('a/big.bin', 5000)
  await file('a/small1.txt', 100)
  await file('a/small2.txt', 200)
  await file('a/deep/x.bin', 2000)
  await file('b/y.bin', 1500)
  await file('root.txt', 10)
})

afterEach(async () => {
  await chmod(join(root, 'locked'), 0o755).catch(() => undefined)
  await rm(root, { recursive: true, force: true })
})

function newManager(onProgress?: (p: ScanProgress) => void): ScanManager {
  return new ScanManager({
    createExecutor: () => new InlineExecutor(),
    concurrency: 3,
    scanOptions: OPTIONS,
    ...(onProgress ? { onProgress } : {})
  })
}

describe('scanDir', () => {
  it('splits big and small files and lists subdirectories', async () => {
    const result = await scanDir(join(root, 'a'), 1, OPTIONS)
    expect(result.subdirs).toEqual(['deep'])
    expect(result.bigFiles.map((f) => f.name)).toEqual(['big.bin'])
    expect(result.smallCount).toBe(2)
    expect(result.smallBytes).toBe(300)
    expect(result.totalBytes).toBe(5300)
    expect(result.fileCount).toBe(3)
  })

  it('reports a missing directory without throwing', async () => {
    const result = await scanDir(join(root, 'nope'), 9, OPTIONS)
    expect(result.error).toBe('ENOENT')
    expect(result.fileCount).toBe(0)
  })

  it('ignores symbolic links', async () => {
    await symlink(join(root, 'a'), join(root, 'link-to-a'))
    await symlink(join(root, 'root.txt'), join(root, 'link-to-file'))
    const result = await scanDir(root, 0, OPTIONS)
    expect(result.subdirs.sort()).toEqual(['a', 'b'])
    expect(result.fileCount).toBe(1)
  })
})

describe('ScanManager', () => {
  it('computes exact recursive totals', async () => {
    const scan = newManager().start(root)
    const summary = await scan.done
    expect(summary.status).toBe('done')
    expect(summary.totalBytes).toBe(5000 + 100 + 200 + 2000 + 1500 + 10)
    expect(summary.files).toBe(6)
    expect(summary.dirs).toBe(4)
    expect(summary.skipped).toBe(0)
  })

  it('returns children sorted by size with a bucket for small files', async () => {
    const scan = newManager().start(root)
    await scan.done
    const { entries } = scan.store.getChildren(scan.store.rootId)
    expect(entries.map((e) => e.kind)).toEqual(['dir', 'dir', 'small'])
    expect(entries.map((e) => e.size)).toEqual([7300, 1500, 10])
    expect(entries[0]).toMatchObject({ kind: 'dir', name: 'a', size: 7300 })
    expect(entries[1]).toMatchObject({ kind: 'dir', name: 'b', size: 1500 })
    expect(entries.at(-1)).toMatchObject({ kind: 'small', items: 1, size: 10 })

    const a = entries[0]
    const inA = scan.store.getChildren(a?.nodeId ?? -1).entries
    expect(inA.map((e) => `${e.kind}:${e.name}`)).toEqual(['file:big.bin', 'dir:deep', 'small:'])
  })

  it('tracks the largest files', async () => {
    const scan = newManager().start(root)
    await scan.done
    const top = scan.store.getTopFiles(2)
    expect(top.map((f) => f.name)).toEqual(['big.bin', 'x.bin'])
    expect(top[0]?.path).toBe(join(root, 'a', 'big.bin'))
  })

  it('survives unreadable directories and reports them', async () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) return // permissions not enforceable
    await mkdir(join(root, 'locked'))
    await file('locked/secret.bin', 3000)
    await chmod(join(root, 'locked'), 0o000)
    const summary = await newManager().start(root).done
    expect(summary.status).toBe('done')
    expect(summary.skipped).toBe(1)
    expect(summary.skippedSample[0]).toMatchObject({ path: join(root, 'locked'), code: 'EACCES' })
    expect(summary.totalBytes).toBe(8810)
  })

  it('can be cancelled', async () => {
    for (let i = 0; i < 40; i++) await mkdir(join(root, `d${i}`))
    const scan = newManager().start(root)
    scan.cancel()
    const summary = await scan.done
    expect(summary.status).toBe('cancelled')
  })

  it('emits progress, including a final event', async () => {
    const events: ScanProgress[] = []
    const summary = await newManager((p) => events.push(p)).start(root).done
    const last = events.at(-1)
    expect(last).toMatchObject({ filesScanned: 6, dirsScanned: 4 })
    expect(summary.status).toBe('done')
  })

  it('scans a wide tree', async () => {
    for (let i = 0; i < 200; i++) {
      await mkdir(join(root, `w${i}`))
      await file(`w${i}/f.txt`, 10)
    }
    const summary = await newManager().start(root).done
    expect(summary.files).toBe(206)
    expect(summary.dirs).toBe(204)
  })
})

describe('TreeStore', () => {
  it('builds paths from the root', () => {
    const store = new TreeStore('/r')
    store.applyResult({ id: 0, subdirs: ['x'], bigFiles: [], smallBytes: 0, smallCount: 0, fileCount: 0, totalBytes: 0, skippedFiles: 0 })
    expect(store.getPath(1)).toBe(join('/r', 'x'))
  })
})
