import type { ProgramInfo } from '@shared/programs'

/** Shape of one entry produced by the PowerShell registry query (all fields optional/loose). */
export interface RawProgram {
  key?: string
  DisplayName?: unknown
  DisplayVersion?: unknown
  Publisher?: unknown
  InstallLocation?: unknown
  EstimatedSize?: unknown
  InstallDate?: unknown
  UninstallString?: unknown
  QuietUninstallString?: unknown
  DisplayIcon?: unknown
  SystemComponent?: unknown
  ParentKeyName?: unknown
  WindowsInstaller?: unknown
}

export interface ParsedProgram {
  info: Omit<ProgramInfo, 'sizeBytes' | 'sizeSource' | 'lastUsedAt'> & { registrySizeBytes: number }
  uninstallString: string
  exeName: string
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')

/** "yyyymmdd" (registry InstallDate) → ms epoch, or null. */
export function parseInstallDate(value: unknown): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(str(value))
  if (!m) return null
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const t = Date.UTC(year, month - 1, day)
  return Number.isFinite(t) && year > 1990 ? t : null
}

/** Extracts the executable file name (lowercase) from a DisplayIcon / path string. */
export function exeNameFrom(icon: string, installLocation: string): string {
  const cleaned = icon.replace(/^"|"$/g, '').replace(/,-?\d+$/, '').replace(/^"(.*?)".*$/, '$1')
  const m = /([^\\/]+\.exe)\s*$/i.exec(cleaned)
  if (m?.[1] && !/^(unins|uninst|msiexec)/i.test(m[1])) return m[1].toLowerCase()
  void installLocation
  return ''
}

/** Turns raw registry entries into user-facing programs: drops system components, updates and duplicates. */
export function parsePrograms(raw: RawProgram[]): ParsedProgram[] {
  const seen = new Set<string>()
  const out: ParsedProgram[] = []
  for (const r of raw) {
    const name = str(r.DisplayName)
    const uninstallString = str(r.UninstallString)
    if (!name || !uninstallString) continue
    if (Number(r.SystemComponent) === 1 || str(r.ParentKeyName)) continue
    if (/^(KB\d+|Security Update|Update for|Hotfix)/i.test(name)) continue
    const dedupe = `${name.toLowerCase()}|${str(r.DisplayVersion)}`
    if (seen.has(dedupe)) continue
    seen.add(dedupe)
    const kb = Number(r.EstimatedSize)
    const installLocation = str(r.InstallLocation).replace(/^"|"$/g, '')
    out.push({
      info: {
        id: `p${out.length}-${Math.abs(hash(str(r.key) || name)).toString(36)}`,
        name,
        version: str(r.DisplayVersion),
        publisher: str(r.Publisher),
        installLocation,
        registrySizeBytes: Number.isFinite(kb) && kb > 0 ? kb * 1024 : 0,
        installedAt: parseInstallDate(r.InstallDate)
      },
      uninstallString,
      exeName: exeNameFrom(str(r.DisplayIcon), installLocation)
    })
  }
  return out
}

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  return h
}

/** Prefetch file names look like "CHROME.EXE-ABCD1234.pf" → last-write time per exe name (latest wins). */
export function parsePrefetch(entries: { Name?: unknown; Time?: unknown }[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const e of entries) {
    const m = /^(.+\.exe)-[0-9A-F]{8}\.pf$/i.exec(str(e.Name))
    const t = Number(e.Time)
    if (!m?.[1] || !Number.isFinite(t)) continue
    const key = m[1].toLowerCase()
    if ((map.get(key) ?? 0) < t) map.set(key, t)
  }
  return map
}

/** Splits a registry uninstall command line into executable + arguments (no shell involved). */
export function splitCommand(command: string): { file: string; args: string[] } | null {
  const c = command.trim()
  const quoted = /^"([^"]+)"\s*(.*)$/.exec(c)
  const [, file, rest] = quoted ?? /^(\S+)\s*(.*)$/.exec(c) ?? []
  if (!file) return null
  const args: string[] = []
  const re = /"([^"]*)"|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(rest ?? '')) !== null) args.push(m[1] ?? m[2] ?? '')
  return { file, args }
}
