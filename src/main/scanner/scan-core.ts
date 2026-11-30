import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { BigFile, DirResult, ScanOptions } from './types'

function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code
    if (typeof code === 'string') return code
  }
  return 'UNKNOWN'
}

/**
 * Scans a single directory, non-recursively and synchronously.
 *
 * Synchronous on purpose: it only ever runs inside a worker thread, where blocking is free and
 * avoids one threadpool round-trip (plus a promise) per file, the dominant cost of a scan.
 * Never throws: unreadable directories are reported through `error`, unreadable files are counted.
 * Symbolic links and junctions are ignored to avoid loops and double counting.
 */
export function scanDirSync(path: string, id: number, options: ScanOptions): DirResult {
  const result: DirResult = {
    id,
    subdirs: [],
    bigFiles: [],
    smallBytes: 0,
    smallCount: 0,
    fileCount: 0,
    totalBytes: 0,
    skippedFiles: 0
  }

  let entries
  try {
    entries = readdirSync(path, { withFileTypes: true })
  } catch (error) {
    result.error = errorCode(error)
    return result
  }

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) {
      result.subdirs.push(entry.name)
      continue
    }
    if (!entry.isFile()) continue
    try {
      const stats = lstatSync(join(path, entry.name), { throwIfNoEntry: false })
      if (!stats) {
        result.skippedFiles += 1
        continue
      }
      const size = options.sizeOnDisk && stats.blocks > 0 ? stats.blocks * 512 : stats.size
      result.fileCount += 1
      result.totalBytes += size
      if (size >= options.bigFileBytes) {
        const big: BigFile = { name: entry.name, size, mtimeMs: stats.mtimeMs }
        result.bigFiles.push(big)
      } else {
        result.smallBytes += size
        result.smallCount += 1
      }
    } catch {
      result.skippedFiles += 1
    }
  }
  return result
}

/** Async wrapper kept for callers outside workers (tests). */
export async function scanDir(path: string, id: number, options: ScanOptions): Promise<DirResult> {
  return scanDirSync(path, id, options)
}
