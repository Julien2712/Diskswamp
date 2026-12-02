export type StartupSource = 'registry' | 'folder' | 'task' | 'service' | 'autostart'

export interface StartupItem {
  /** Opaque id; what it controls is looked up in the main process. */
  id: string
  name: string
  command: string
  source: StartupSource
  enabled: boolean
  /** Key of a known program (explanation text lives in the i18n catalog), if recognised. */
  known: string | null
  /** true when the item needs administrator rights to be changed. */
  needsAdmin: boolean
}

export interface StartupResult {
  supported: boolean
  platform: string
  items: StartupItem[]
}

export interface StartupToggleRequest {
  id: string
  enabled: boolean
}
