import { closeSync, openSync, readSync } from 'node:fs'
import { parentPort } from 'node:worker_threads'
import type { TreeColumns } from '../columns'
import { scanMft, type MftProgress } from './mft-scan'

export interface MftRequest {
  devicePath: string
  bigFileBytes: number
  sizeOnDisk: boolean
}

export type MftMessage =
  | ({ type: 'progress' } & MftProgress)
  | { type: 'done'; columns: TreeColumns; files: number; dirs: number; bytes: number; corruptRecords: number }
  | { type: 'error'; code: string; message: string }

if (!parentPort) throw new Error('mft-worker must run inside a worker thread')
const port = parentPort

function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code
    if (typeof code === 'string') return code
  }
  return 'UNKNOWN'
}

port.on('message', (request: MftRequest) => {
  let fd: number | null = null
  try {
    // Opening a raw volume (\\.\C:) needs administrator rights on Windows.
    fd = openSync(request.devicePath, 'r')
    const handle = fd
    const result = scanMft(
      { read: (position, buffer) => readSync(handle, buffer, 0, buffer.length, position) },
      { bigFileBytes: request.bigFileBytes, sizeOnDisk: request.sizeOnDisk },
      { onProgress: (p) => port.postMessage({ type: 'progress', ...p } satisfies MftMessage) }
    )
    const c = result.columns
    const message: MftMessage = {
      type: 'done', columns: c, files: result.files, dirs: result.dirs, bytes: result.bytes,
      corruptRecords: result.corruptRecords
    }
    const transfer = [c.childCount, c.fileCount, c.totalBytes, c.smallBytes, c.smallCount, c.bigOwner, c.bigSize, c.bigMtime]
    port.postMessage(message, transfer.map((a) => a.buffer as ArrayBuffer))
  } catch (error) {
    const code = error instanceof Error && error.name === 'MftError' ? (error as { code?: string }).code ?? 'UNKNOWN' : errorCode(error)
    port.postMessage({ type: 'error', code, message: error instanceof Error ? error.message : String(error) } satisfies MftMessage)
  } finally {
    if (fd !== null) closeSync(fd)
  }
})
