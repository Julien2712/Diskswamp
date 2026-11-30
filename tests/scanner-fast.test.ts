import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { InlineExecutor } from '../src/main/scanner/executor'
import { classifyError, windowsDevicePath, type FastRun, type FastScanner } from '../src/main/scanner/mft/mft-runner'
import { scanMft } from '../src/main/scanner/mft/mft-scan'
import { ScanManager } from '../src/main/scanner/scan-manager'
import { buildVolume, dir, file } from './helpers/ntfs-builder'

let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'disksweep-fast-'))
  await mkdir(join(root, 'a'))
  await writeFile(join(root, 'a', 'x.bin'), Buffer.alloc(4000, 1))
})
afterEach(async () => rm(root, { recursive: true, force: true }))

function fastFromVolume(): FastScanner {
  const list = Array.from({ length: 40 }, () => null) as (ReturnType<typeof file> | null)[]
  list[5] = { dir: true, names: [{ parent: 5, name: '.' }] }
  list[30] = dir(5, 'mftdir')
  list[31] = file(30, 'from-mft.bin', 9000)
  const { reader } = buildVolume(list)
  return {
    supports: () => true,
    run(_root, options, onProgress): FastRun {
      const r = scanMft(reader, options, { onProgress })
      return { promise: Promise.resolve({ ok: true as const, columns: r.columns, files: r.files, bytes: r.bytes, corruptRecords: 0 }), cancel: () => undefined }
    }
  }
}

function manager(fast?: FastScanner): ScanManager {
  return new ScanManager({
    createExecutor: () => new InlineExecutor(),
    concurrency: 2,
    scanOptions: { bigFileBytes: 1000 },
    ...(fast ? { fast } : {})
  })
}

describe('ScanManager fast path', () => {
  it('uses the MFT result when available', async () => {
    const scan = manager(fastFromVolume()).start(root)
    const summary = await scan.done
    expect(summary).toMatchObject({ status: 'done', mode: 'mft', totalBytes: 9000, files: 1 })
    expect(scan.store.getChildren(0).entries[0]).toMatchObject({ name: 'mftdir', size: 9000 })
  })

  it.each(['not-admin', 'not-ntfs', 'error'] as const)('falls back to the directory walk when fast mode is unavailable (%s)', async (reason) => {
    const fast: FastScanner = {
      supports: () => true,
      run: () => ({ promise: Promise.resolve({ ok: false as const, reason, message: 'nope' }), cancel: () => undefined })
    }
    const summary = await manager(fast).start(root).done
    expect(summary).toMatchObject({ status: 'done', mode: 'classic', fastUnavailable: reason, totalBytes: 4000 })
  })

  it('ignores the fast scanner for roots it does not support', async () => {
    const fast: FastScanner = { supports: () => false, run: () => { throw new Error('should not run') } }
    const summary = await manager(fast).start(root).done
    expect(summary).toMatchObject({ mode: 'classic', totalBytes: 4000 })
    expect(summary.fastUnavailable).toBeUndefined()
  })

  it('can be cancelled while the fast scan is running', async () => {
    let cancelled = false
    const fast: FastScanner = {
      supports: () => true,
      run: () => ({ promise: new Promise(() => undefined), cancel: () => { cancelled = true } })
    }
    const scan = manager(fast).start(root)
    await new Promise((resolve) => setTimeout(resolve, 10)) // let the deferred start launch the fast run
    scan.cancel()
    expect((await scan.done).status).toBe('cancelled')
    expect(cancelled).toBe(true)
  })

  it('launches nothing when cancelled before the scan has started', async () => {
    let started = false
    const fast: FastScanner = {
      supports: () => true,
      run: () => {
        started = true
        return { promise: new Promise(() => undefined), cancel: () => undefined }
      }
    }
    const scan = manager(fast).start(root)
    scan.cancel()
    expect((await scan.done).status).toBe('cancelled')
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(started).toBe(false)
  })
})

describe('MFT runner helpers', () => {
  it('maps drive roots to raw volume devices', () => {
    expect(windowsDevicePath('C:\\')).toBe('\\\\.\\C:')
    expect(windowsDevicePath('d:')).toBe('\\\\.\\D:')
    expect(windowsDevicePath('C:\\Users')).toBeNull()
    expect(windowsDevicePath('/')).toBeNull()
  })

  it('classifies open errors', () => {
    expect(classifyError('EPERM')).toBe('not-admin')
    expect(classifyError('EACCES')).toBe('not-admin')
    expect(classifyError('NOT_NTFS')).toBe('not-ntfs')
    expect(classifyError('READ_ERROR')).toBe('error')
  })
})
