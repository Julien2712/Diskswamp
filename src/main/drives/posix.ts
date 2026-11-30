import type { DriveInfo } from '@shared/types'
import { buildDriveInfo, withTimeout, type MountCandidate, type StatFsFn } from './types'

const PROBE_TIMEOUT_MS = 3000

/** Real, user-relevant filesystems. Pseudo filesystems (proc, tmpfs, cgroup, squashfs...) are excluded. */
const LINUX_FS_ALLOWLIST = new Set([
  'ext2', 'ext3', 'ext4', 'xfs', 'btrfs', 'zfs', 'f2fs', 'jfs', 'reiserfs',
  'vfat', 'exfat', 'ntfs', 'ntfs3', 'fuseblk', 'hfsplus', 'apfs',
  'nfs', 'nfs4', 'cifs', 'smb3', '9p', 'drvfs'
])

function unescapeMountField(value: string): string {
  return value.replace(/\\([0-7]{3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)))
}

/** Parses `/proc/mounts` into candidates, keeping one entry per device (shortest mount point wins). */
export function parseProcMounts(text: string): MountCandidate[] {
  const byDevice = new Map<string, MountCandidate>()
  for (const line of text.split('\n')) {
    const parts = line.trim().split(/\s+/)
    if (parts.length < 3) continue
    const [rawDevice, rawMount, fsType] = parts as [string, string, string]
    const mountPoint = unescapeMountField(rawMount)
    const allowed = LINUX_FS_ALLOWLIST.has(fsType) || (fsType === 'overlay' && mountPoint === '/')
    if (!allowed) continue
    const key = fsType === 'overlay' ? 'overlay:/' : rawDevice
    const existing = byDevice.get(key)
    if (!existing || mountPoint.length < existing.mountPoint.length) {
      byDevice.set(key, { mountPoint, fsType })
    }
  }
  return [...byDevice.values()]
}

async function statCandidates(candidates: MountCandidate[], statfs: StatFsFn): Promise<DriveInfo[]> {
  const results = await Promise.all(
    candidates.map(async (candidate): Promise<DriveInfo | null> => {
      try {
        const stat = await withTimeout(statfs(candidate.mountPoint), PROBE_TIMEOUT_MS)
        return buildDriveInfo(candidate, stat)
      } catch {
        return null
      }
    })
  )
  return results.filter((d): d is DriveInfo => d !== null)
}

export interface PosixDeps {
  statfs: StatFsFn
  readFile: (path: string) => Promise<string>
  /** Names of entries in /Volumes that are real mounts (not symlinks), macOS only. */
  listMacVolumes: () => Promise<string[]>
}

export async function listLinuxDrives(deps: PosixDeps): Promise<DriveInfo[]> {
  let text = ''
  try {
    text = await deps.readFile('/proc/mounts')
  } catch {
    // /proc unavailable: fall back to the root filesystem only
  }
  const candidates = parseProcMounts(text)
  if (candidates.length === 0) candidates.push({ mountPoint: '/', fsType: null })
  return statCandidates(candidates, deps.statfs)
}

export async function listMacDrives(deps: PosixDeps): Promise<DriveInfo[]> {
  const volumes = await deps.listMacVolumes().catch(() => [] as string[])
  const candidates: MountCandidate[] = [
    { mountPoint: '/', fsType: null, label: 'Macintosh HD' },
    ...volumes.map((name) => ({ mountPoint: `/Volumes/${name}`, fsType: null, label: name }))
  ]
  return statCandidates(candidates, deps.statfs)
}
