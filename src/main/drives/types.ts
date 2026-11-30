import type { DriveInfo } from '@shared/types'

/** Subset of `fs.StatsFs` we need; injectable for tests. */
export interface StatFsResult {
  bsize: number
  blocks: number
  bfree: number
  bavail: number
}

export type StatFsFn = (path: string) => Promise<StatFsResult>

export interface MountCandidate {
  mountPoint: string
  fsType: string | null
  label?: string | null
}

/** Turns a mount candidate + statfs result into a DriveInfo, or null for empty/virtual volumes. */
export function buildDriveInfo(candidate: MountCandidate, stat: StatFsResult): DriveInfo | null {
  if (!(stat.blocks > 0) || !(stat.bsize > 0)) return null
  const totalBytes = stat.blocks * stat.bsize
  const freeBytes = Math.min(stat.bavail * stat.bsize, totalBytes)
  const usedBytes = Math.max(0, totalBytes - stat.bfree * stat.bsize)
  return {
    id: candidate.mountPoint,
    mountPoint: candidate.mountPoint,
    label: candidate.label ?? null,
    fsType: candidate.fsType,
    totalBytes,
    usedBytes,
    freeBytes
  }
}

/** Rejects after `ms` so a hung network/removable drive cannot block detection. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    )
  })
}
