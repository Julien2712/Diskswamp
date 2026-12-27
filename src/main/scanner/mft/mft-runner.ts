import { Worker } from 'node:worker_threads'
import type { TreeColumns } from '../columns'
import type { MftProgress } from './mft-scan'
import type { MftMessage, MftRequest } from './mft-worker'
import type { ScanOptions } from '../types'

export type FastUnavailable = 'not-admin' | 'not-ntfs' | 'error'

export type FastOutcome =
  | { ok: true; columns: TreeColumns; files: number; bytes: number; corruptRecords: number }
  | { ok: false; reason: FastUnavailable; message: string }

export interface FastRun {
  promise: Promise<FastOutcome>
  cancel: () => void
}

/** A faster, platform-specific alternative to the directory walk (NTFS MFT reading). */
export interface FastScanner {
  supports(rootPath: string): boolean
  run(rootPath: string, options: ScanOptions, onProgress: (p: MftProgress) => void): FastRun
}

const DRIVE_ROOT = /^([A-Za-z]):[\\/]?$/

/** `C:\` -> `\\.\C:` (raw volume device). */
export function windowsDevicePath(rootPath: string): string | null {
  const match = DRIVE_ROOT.exec(rootPath)
  return match ? `\\\\.\\${(match[1] as string).toUpperCase()}:` : null
}

export function classifyError(code: string): FastUnavailable {
  if (code === 'EPERM' || code === 'EACCES') return 'not-admin'
  if (code === 'NOT_NTFS') return 'not-ntfs'
  return 'error'
}

export function createMftRunner(
  workerPath: string,
  platform: string = process.platform,
  devicePathFor: (rootPath: string) => string | null = windowsDevicePath
): FastScanner {
  return {
    supports: (rootPath) => platform === 'win32' && devicePathFor(rootPath) !== null,

    run(rootPath, options, onProgress): FastRun {
      let worker: Worker | null = null
      let settle: (outcome: FastOutcome) => void = () => undefined
      const promise = new Promise<FastOutcome>((resolve) => {
        settle = resolve
      })

      const devicePath = devicePathFor(rootPath)
      if (!devicePath) {
        settle({ ok: false, reason: 'error', message: 'Not a drive root' })
        return { promise, cancel: () => undefined }
      }

      try {
        worker = new Worker(workerPath)
      } catch (error) {
        settle({ ok: false, reason: 'error', message: error instanceof Error ? error.message : String(error) })
        return { promise, cancel: () => undefined }
      }

      const finish = (outcome: FastOutcome): void => {
        settle(outcome)
        void worker?.terminate()
      }
      worker.on('message', (message: MftMessage) => {
        if (message.type === 'progress') onProgress(message)
        else if (message.type === 'done') {
          finish({
            ok: true, columns: message.columns, files: message.files, bytes: message.bytes,
            corruptRecords: message.corruptRecords
          })
        } else finish({ ok: false, reason: classifyError(message.code), message: message.message })
      })
      worker.on('error', (error: Error) => finish({ ok: false, reason: 'error', message: error.message }))
      worker.on('exit', (code) => finish({ ok: false, reason: 'error', message: `MFT worker exited with code ${code}` }))

      const request: MftRequest = { devicePath, bigFileBytes: options.bigFileBytes, sizeOnDisk: options.sizeOnDisk }
      worker.postMessage(request)
      return {
        promise,
        cancel: () => {
          finish({ ok: false, reason: 'error', message: 'Cancelled' })
        }
      }
    }
  }
}
