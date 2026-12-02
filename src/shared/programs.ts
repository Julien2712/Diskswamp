export interface ProgramInfo {
  /** Opaque id; the uninstall command is looked up from it in the main process. */
  id: string
  name: string
  version: string
  publisher: string
  installLocation: string
  /** Size in bytes (0 when unknown). */
  sizeBytes: number
  sizeSource: 'folder' | 'registry' | 'unknown'
  /** ms since epoch, or null when unknown. */
  installedAt: number | null
  lastUsedAt: number | null
}

export interface ProgramsResult {
  supported: boolean
  platform: string
  programs: ProgramInfo[]
}

export interface UninstallRequest {
  id: string
}

export interface UninstallResult {
  started: boolean
}
