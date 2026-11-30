import { lstat, readdir, readFile, statfs } from 'node:fs/promises'
import type { DriveInfo } from '@shared/types'
import { listLinuxDrives, listMacDrives, type PosixDeps } from './posix'
import type { StatFsFn } from './types'
import { listWindowsDrives } from './windows'

const defaultStatfs: StatFsFn = async (path) => {
  const s = await statfs(path)
  return { bsize: s.bsize, blocks: s.blocks, bfree: s.bfree, bavail: s.bavail }
}

const defaultPosixDeps: PosixDeps = {
  statfs: defaultStatfs,
  readFile: (path) => readFile(path, 'utf8'),
  listMacVolumes: async () => {
    const names = await readdir('/Volumes')
    const real: string[] = []
    for (const name of names) {
      const info = await lstat(`/Volumes/${name}`).catch(() => null)
      if (info && !info.isSymbolicLink()) real.push(name)
    }
    return real
  }
}

/** Lists all mounted drives for the given platform, sorted by mount point. */
export async function listDrives(
  platform: NodeJS.Platform = process.platform,
  deps: PosixDeps = defaultPosixDeps
): Promise<DriveInfo[]> {
  let drives: DriveInfo[]
  if (platform === 'win32') drives = await listWindowsDrives(deps.statfs)
  else if (platform === 'darwin') drives = await listMacDrives(deps)
  else drives = await listLinuxDrives(deps)
  return drives.sort((a, b) => a.mountPoint.localeCompare(b.mountPoint))
}
