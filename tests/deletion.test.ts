import { access, mkdir, mkdtemp, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { deleteItems, dropNested, type DeleteDeps } from '../src/main/deletion'
import { protectedReason } from '../src/main/safety'
import { InlineExecutor } from '../src/main/scanner/executor'
import { ScanManager } from '../src/main/scanner/scan-manager'
import type { TreeStore } from '../src/main/scanner/tree-store'

let root: string
let bin: string
const env = { platform: 'linux', homeDir: '/home/someone' }

async function put(path: string, bytes: number): Promise<void> {
  await writeFile(join(root, path), Buffer.alloc(bytes, 1))
}

async function scan(): Promise<TreeStore> {
  const s = new ScanManager({ createExecutor: () => new InlineExecutor(), concurrency: 2, scanOptions: { bigFileBytes: 1000 } }).start(root)
  await s.done
  return s.store
}

/** Trash double: moves items into a temp folder, like a recycle bin would. */
const deps = (): DeleteDeps => ({
  trash: async (p) => rename(p, join(bin, `${Date.now()}-${basename(p)}`)),
  remove: async (p) => rm(p, { recursive: true })
})

const exists = (p: string): Promise<boolean> => access(p).then(() => true, () => false)

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'disksweep-del-'))
  bin = await mkdtemp(join(tmpdir(), 'disksweep-bin-'))
  await mkdir(join(root, 'a/deep'), { recursive: true })
  await mkdir(join(root, 'b'))
  await put('a/big.bin', 5000)
  await put('a/small.txt', 100)
  await put('a/deep/x.bin', 2000)
  await put('b/y.bin', 1500)
  await put('root.bin', 3000)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
  await rm(bin, { recursive: true, force: true })
})

describe('deleteItems', () => {
  it('moves a file to the bin and updates every ancestor', async () => {
    const store = await scan()
    expect(store.getNode(0)?.size).toBe(11600)
    const [result] = await deleteItems(store, [join(root, 'a/big.bin')], { permanent: false, scanRunning: false, env }, deps())
    expect(result).toMatchObject({ ok: true, freedBytes: 5000, freedFiles: 1 })
    expect(await exists(join(root, 'a/big.bin'))).toBe(false)
    expect(await readdir(bin)).toHaveLength(1)
    expect(store.getNode(0)?.size).toBe(6600)
    expect(store.getNode(0)?.files).toBe(4)
    expect(store.getTopFiles(10).map((f) => f.name)).not.toContain('big.bin')
  })

  it('removes a folder with everything below it', async () => {
    const store = await scan()
    const [result] = await deleteItems(store, [join(root, 'a')], { permanent: false, scanRunning: false, env }, deps())
    expect(result).toMatchObject({ ok: true, freedBytes: 7100, freedFiles: 3 })
    expect(store.getNode(0)?.size).toBe(4500)
    expect(store.getChildren(0).entries.map((e) => e.name)).toEqual(['root.bin', 'b'])
    expect(store.getTopFiles(10).map((f) => f.name)).toEqual(['root.bin', 'y.bin'])
  })

  it('deletes permanently when asked', async () => {
    const store = await scan()
    const [result] = await deleteItems(store, [join(root, 'b')], { permanent: true, scanRunning: false, env }, deps())
    expect(result?.ok).toBe(true)
    expect(await exists(join(root, 'b'))).toBe(false)
    expect(await readdir(bin)).toHaveLength(0)
  })

  it('refuses anything the scan did not show', async () => {
    const store = await scan()
    const outside = await mkdtemp(join(tmpdir(), 'disksweep-outside-'))
    await writeFile(join(outside, 'secret.txt'), 'x')
    const asked = [
      join(root, 'a/small.txt'), // aggregated small file: not individually listed
      join(root, 'does-not-exist'),
      join(root, '..', 'sneaky'),
      join(outside, 'secret.txt'),
      join(root, 'a/../../etc')
    ]
    const results = await deleteItems(store, asked, { permanent: true, scanRunning: false, env }, deps())
    expect(results.every((r) => !r.ok && r.error?.code === 'NOT_IN_SCAN')).toBe(true)
    expect(await exists(join(outside, 'secret.txt'))).toBe(true)
    expect(await exists(join(root, 'a/small.txt'))).toBe(true)
    await rm(outside, { recursive: true, force: true })
  })

  it('never deletes the scan root', async () => {
    const store = await scan()
    const [result] = await deleteItems(store, [root], { permanent: true, scanRunning: false, env }, deps())
    expect(result?.error?.code).toBe('PROTECTED')
    expect(await exists(root)).toBe(true)
  })

  it('refuses while the scan is still running', async () => {
    const store = await scan()
    const [result] = await deleteItems(store, [join(root, 'b')], { permanent: false, scanRunning: true, env }, deps())
    expect(result?.error?.code).toBe('SCAN_RUNNING')
    expect(await exists(join(root, 'b'))).toBe(true)
  })

  it('keeps going after a failure and leaves the tree untouched for it', async () => {
    const store = await scan()
    const failing: DeleteDeps = {
      trash: async (p) => {
        if (p.endsWith('root.bin')) throw new Error('EBUSY: file is locked')
        await rename(p, join(bin, basename(p)))
      },
      remove: async () => undefined
    }
    const results = await deleteItems(store, [join(root, 'root.bin'), join(root, 'b')], { permanent: false, scanRunning: false, env }, failing)
    expect(results[0]).toMatchObject({ ok: false, error: { code: 'FAILED', message: 'EBUSY: file is locked' } })
    expect(results[1]?.ok).toBe(true)
    expect(store.getNode(0)?.size).toBe(11600 - 1500)
    expect(store.getChildren(0).entries.some((e) => e.name === 'root.bin')).toBe(true)
  })

  it('refuses when a folder above the item was replaced by a link after the scan', async () => {
    const store = await scan()
    const outside = await mkdtemp(join(tmpdir(), 'disksweep-outside-'))
    await writeFile(join(outside, 'big.bin'), Buffer.alloc(5000, 1))
    await rm(join(root, 'a'), { recursive: true })
    await symlink(outside, join(root, 'a'))
    const [result] = await deleteItems(store, [join(root, 'a/big.bin')], { permanent: true, scanRunning: false, env }, deps())
    expect(result?.error?.code).toBe('CHANGED')
    expect(await exists(join(outside, 'big.bin'))).toBe(true)
    await rm(outside, { recursive: true, force: true })
  })

  it('ignores paths nested inside another selected path', () => {
    expect(dropNested(['/r/a', '/r/a/b.txt', '/r/c', '/r/a'], false, '/')).toEqual(['/r/a', '/r/c'])
    expect(dropNested(['C:\\R\\A', 'c:\\r\\a\\b.txt'], true, '\\')).toEqual(['C:\\R\\A'])
    expect(dropNested(['/r/ab', '/r/a'], false, '/')).toEqual(['/r/ab', '/r/a'])
  })
})

describe('protectedReason', () => {
  const win = { platform: 'win32', homeDir: 'C:\\Users\\Julien' }

  it.each([
    ['C:\\', 'root'], ['D:\\', 'root'], ['c:', 'root'],
    ['C:\\Users', 'home'], ['C:\\Users\\Julien', 'home'], ['c:\\users\\julien\\', 'home'],
    ['C:\\Windows', 'system'], ['C:\\Windows\\System32\\drivers', 'system'], ['C:\\Program Files\\App', 'system'],
    ['C:\\Program Files (x86)', 'system'], ['C:\\$Recycle.Bin', 'system'], ['C:\\System Volume Information', 'system'],
    ['C:\\pagefile.sys', 'system']
  ])('refuses %s on Windows', (path, reason) => {
    expect(protectedReason(path, win)).toBe(reason)
  })

  it.each([
    'C:\\Users\\Julien\\Downloads', 'C:\\Users\\Julien\\AppData\\Local\\Temp', 'D:\\Games\\Old',
    'C:\\Windows\\Temp', 'C:\\Windows\\Temp\\junk', 'C:\\Windows\\SoftwareDistribution\\Download\\x', 'C:\\ProgramData\\Cache'
  ])('allows %s on Windows', (path) => {
    expect(protectedReason(path, win)).toBeNull()
  })

  const posix = { platform: 'linux', homeDir: '/home/julien' }
  it.each([['/', 'root'], ['/home/julien', 'home'], ['/home', 'home'], ['/usr', 'system'], ['/usr/lib/x', 'system'], ['/etc/passwd', 'system'], ['/System/Library', 'system']])(
    'refuses %s on POSIX', (path, reason) => { expect(protectedReason(path, posix)).toBe(reason) }
  )
  it.each(['/home/julien/Downloads', '/var/log/old.log', '/tmp/x', '/opt/app', '/usrlocal/x', '/home/julien/.cache'])(
    'allows %s on POSIX', (path) => { expect(protectedReason(path, posix)).toBeNull() }
  )
})
