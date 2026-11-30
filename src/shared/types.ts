/** A mounted drive / partition with its capacity figures (bytes). */
export interface DriveInfo {
  /** Stable identifier, equal to the mount point (e.g. `C:\` or `/`). */
  id: string
  mountPoint: string
  /** Volume label when known. */
  label: string | null
  /** Filesystem type when known (ext4, ntfs, ...). */
  fsType: string | null
  totalBytes: number
  usedBytes: number
  /** Space available to the current user. */
  freeBytes: number
}
