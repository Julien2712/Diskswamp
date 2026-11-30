import { lstat, opendir } from 'node:fs/promises'
import { join } from 'node:path'
import type { BigFile, DirResult, ScanOptions } from './types'

const STAT_CONCURRENCY = 64

function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code
    if (typeof code === 'string') return code
  }
  return 'UNKNOWN'
}

/**
 * Scans a single directory, non-recursively.
 * Never throws: unreadable directories are reported through `error`, unreadable files are counted.
 * Symbolic links and junctions are ignored to avoid loops and double counting.
 */
export async function scanDir(path: string, id: number, options: ScanOptions): Promise<DirResult> {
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

  const fileNames: string[] = []
  try {
    const dir = await opendir(path)
    for await (const entry of dir) {
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) result.subdirs.push(entry.name)
      else if (entry.isFile()) fileNames.push(entry.name)
    }
  } catch (error) {
    // Keep whatever was read before the failure, but flag the directory.
    result.error = errorCode(error)
  }

  for (let i = 0; i < fileNames.length; i += STAT_CONCURRENCY) {
    const chunk = fileNames.slice(i, i + STAT_CONCURRENCY)
    await Promise.all(
      chunk.map(async (name) => {
        try {
          const stats = await lstat(join(path, name))
          const size = options.sizeOnDisk && stats.blocks > 0 ? stats.blocks * 512 : stats.size
          result.fileCount += 1
          result.totalBytes += size
          if (size >= options.bigFileBytes) {
            const big: BigFile = { name, size, mtimeMs: stats.mtimeMs }
            result.bigFiles.push(big)
          } else {
            result.smallBytes += size
            result.smallCount += 1
          }
        } catch {
          result.skippedFiles += 1
        }
      })
    )
  }
  return result
}
