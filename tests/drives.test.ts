import { describe, expect, it } from 'vitest'
import { listDrives } from '../src/main/drives'
import { parseProcMounts, type PosixDeps } from '../src/main/drives/posix'
import { buildDriveInfo, withTimeout, type StatFsFn } from '../src/main/drives/types'
import { listWindowsDrives } from '../src/main/drives/windows'
import { formatBytes, usedPercent } from '../src/renderer/src/lib/format'

const GIB = 1024 ** 3

/** 100 GiB total, 40 GiB free, 4 KiB blocks. */
const sampleStat = {
  bsize: 4096,
  blocks: (100 * GIB) / 4096,
  bfree: (40 * GIB) / 4096,
  bavail: (40 * GIB) / 4096
}

describe('buildDriveInfo', () => {
  it('computes total, used and free bytes', () => {
    const info = buildDriveInfo({ mountPoint: 'C:\\', fsType: null }, sampleStat)
    expect(info).toMatchObject({
      id: 'C:\\',
      totalBytes: 100 * GIB,
      usedBytes: 60 * GIB,
      freeBytes: 40 * GIB,
      label: null
    })
  })

  it('ignores empty volumes', () => {
    expect(buildDriveInfo({ mountPoint: '/x', fsType: null }, { ...sampleStat, blocks: 0 })).toBeNull()
  })
})

describe('parseProcMounts', () => {
  const mounts = [
    'proc /proc proc rw 0 0',
    'tmpfs /run tmpfs rw 0 0',
    '/dev/sda2 / ext4 rw 0 0',
    '/dev/sda2 /var/lib/docker ext4 rw 0 0',
    '/dev/sdb1 /mnt/My\\040Disk ntfs3 rw 0 0',
    '/dev/loop0 /snap/core squashfs ro 0 0',
    'overlay / overlay rw 0 0'
  ].join('\n')

  it('keeps real filesystems, dedupes by device and decodes escapes', () => {
    const result = parseProcMounts(mounts)
    expect(result.map((m) => m.mountPoint).sort()).toEqual(['/', '/', '/mnt/My Disk'].sort())
    expect(result.some((m) => m.mountPoint === '/var/lib/docker')).toBe(false)
    expect(result.some((m) => m.fsType === 'squashfs' || m.fsType === 'tmpfs')).toBe(false)
  })
})

describe('listWindowsDrives', () => {
  it('returns only the letters that answer, ignoring failures', async () => {
    const statfs: StatFsFn = async (path) => {
      if (path === 'C:\\' || path === 'D:\\') return sampleStat
      throw new Error('ENOENT')
    }
    const drives = await listWindowsDrives(statfs)
    expect(drives.map((d) => d.mountPoint)).toEqual(['C:\\', 'D:\\'])
  })
})

describe('listDrives', () => {
  const deps = (over: Partial<PosixDeps> = {}): PosixDeps => ({
    statfs: async () => sampleStat,
    readFile: async () => '/dev/sda2 / ext4 rw 0 0\n/dev/sdb1 /data xfs rw 0 0',
    listMacVolumes: async () => ['Backup'],
    ...over
  })

  it('lists Linux drives from /proc/mounts, sorted', async () => {
    const drives = await listDrives('linux', deps())
    expect(drives.map((d) => d.mountPoint)).toEqual(['/', '/data'])
  })

  it('falls back to the root when /proc/mounts is unreadable', async () => {
    const drives = await listDrives(
      'linux',
      deps({
        readFile: async () => {
          throw new Error('ENOENT')
        }
      })
    )
    expect(drives.map((d) => d.mountPoint)).toEqual(['/'])
  })

  it('lists macOS root and real volumes', async () => {
    const drives = await listDrives('darwin', deps())
    expect(drives.map((d) => d.mountPoint)).toEqual(['/', '/Volumes/Backup'])
  })

  it('does not fail when one drive hangs or errors', async () => {
    const drives = await listDrives(
      'linux',
      deps({
        statfs: async (path) => {
          if (path === '/data') throw new Error('EIO')
          return sampleStat
        }
      })
    )
    expect(drives.map((d) => d.mountPoint)).toEqual(['/'])
  })
})

describe('withTimeout', () => {
  it('rejects when the promise is too slow', async () => {
    await expect(withTimeout(new Promise(() => undefined), 20)).rejects.toThrow('timeout')
  })
})

describe('formatBytes / usedPercent', () => {
  it('formats with binary units', () => {
    expect(formatBytes(0)).toBe('0\u00a0B')
    expect(formatBytes(1536, 'en')).toBe('1.5\u00a0KB')
    expect(formatBytes(100 * GIB, 'en')).toBe('100\u00a0GB')
  })

  it('uses locale decimals', () => {
    expect(formatBytes(1536, 'fr')).toBe('1,5\u00a0KB')
  })

  it('clamps percentages', () => {
    expect(usedPercent(60, 100)).toBe(60)
    expect(usedPercent(200, 100)).toBe(100)
    expect(usedPercent(10, 0)).toBe(0)
  })
})
