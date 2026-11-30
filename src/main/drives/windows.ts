import type { DriveInfo } from '@shared/types'
import { buildDriveInfo, withTimeout, type StatFsFn } from './types'

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const PROBE_TIMEOUT_MS = 3000

/**
 * Windows has no mount table to read: probe every drive letter with statfs.
 * Missing letters throw and are ignored; slow network/removable drives are cut off by a timeout.
 */
export async function listWindowsDrives(statfs: StatFsFn): Promise<DriveInfo[]> {
  const results = await Promise.all(
    [...LETTERS].map(async (letter): Promise<DriveInfo | null> => {
      const mountPoint = `${letter}:\\`
      try {
        const stat = await withTimeout(statfs(mountPoint), PROBE_TIMEOUT_MS)
        return buildDriveInfo({ mountPoint, fsType: null }, stat)
      } catch {
        return null
      }
    })
  )
  return results.filter((d): d is DriveInfo => d !== null)
}
