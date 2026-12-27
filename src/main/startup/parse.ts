import { createHash } from 'node:crypto'
import type { StartupItem, StartupSource } from '@shared/startup'
import { recogniseProgram } from './known'

export interface RawStartup {
  source?: unknown
  name?: unknown
  command?: unknown
  /** Registry hive scope or folder scope: 'user' | 'machine'. */
  scope?: unknown
  /** Registry approval bytes (StartupApproved) for registry/folder items. */
  approved?: unknown
  /** Scheduled tasks / services. */
  state?: unknown
  path?: unknown
}

/** What the main process needs to toggle an item; never sent to the renderer. */
export interface StartupTarget {
  source: StartupSource
  scope: 'user' | 'machine'
  name: string
  path: string
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** StartupApproved values: first byte even (02/06) = enabled, odd (03/07) = disabled. Missing = enabled. */
export function isApprovedEnabled(bytes: unknown): boolean {
  if (!Array.isArray(bytes) || bytes.length === 0) return true
  const first = Number(bytes[0])
  return Number.isFinite(first) ? first % 2 === 0 : true
}

const SOURCES: StartupSource[] = ['registry', 'folder', 'task', 'service']

export function parseStartup(raw: RawStartup[]): { item: StartupItem; target: StartupTarget }[] {
  const out: { item: StartupItem; target: StartupTarget }[] = []
  const seen = new Set<string>()
  for (const r of raw) {
    const source = SOURCES.find((s) => s === r.source)
    const name = str(r.name)
    if (!source || !name) continue
    const scope = r.scope === 'machine' ? 'machine' : 'user'
    const key = `${source}|${scope}|${name.toLowerCase()}|${str(r.path)}`
    if (seen.has(key)) continue
    seen.add(key)
    const command = str(r.command)
    const enabled = source === 'registry' || source === 'folder' ? isApprovedEnabled(r.approved) : str(r.state).toLowerCase() !== 'disabled' && str(r.state).toLowerCase() !== 'manual'
    out.push({
      item: {
        // Derived from the item itself: an id kept by the page still means the same item after a refresh.
        id: createHash('sha1').update(key).digest('hex').slice(0, 16),
        name,
        command,
        source,
        enabled,
        known: recogniseProgram(name, command),
        needsAdmin: scope === 'machine' || source === 'task' || source === 'service'
      },
      target: { source, scope, name, path: str(r.path) }
    })
  }
  return out
}

/** Minimal .desktop parser for Linux autostart entries. */
export function parseDesktopEntry(text: string): { name: string; exec: string; hidden: boolean } {
  const section = /\[Desktop Entry\]([\s\S]*?)(?:\n\[|$)/.exec(text)?.[1] ?? text
  const get = (key: string): string => new RegExp(`^${key}=(.*)$`, 'm').exec(section)?.[1]?.trim() ?? ''
  const hidden = /^true$/i.test(get('Hidden')) || /^false$/i.test(get('X-GNOME-Autostart-enabled'))
  return { name: get('Name'), exec: get('Exec'), hidden }
}

/** Returns .desktop content with Hidden set (replaces or appends inside [Desktop Entry]). */
export function setDesktopHidden(text: string, hidden: boolean): string {
  const value = hidden ? 'true' : 'false'
  const stripped = text.replace(/^(Hidden|X-GNOME-Autostart-enabled)=.*\r?\n?/gm, '')
  return stripped.replace(/^\[Desktop Entry\]\s*$/m, `[Desktop Entry]\nHidden=${value}`)
}
