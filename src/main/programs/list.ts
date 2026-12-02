import { execFile } from 'node:child_process'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { ProgramInfo } from '@shared/programs'
import { parsePrefetch, parsePrograms, type RawProgram } from './parse'

const run = promisify(execFile)

export interface ListedProgram {
  info: ProgramInfo
  /** Windows: registry uninstall command. macOS: absolute .app path. */
  action: { kind: 'command'; command: string } | { kind: 'trash'; path: string }
}

const WIN_SCRIPT = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
$roots = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
$apps = Get-ItemProperty $roots | Where-Object { $_.DisplayName } | ForEach-Object {
  [pscustomobject]@{ key=$_.PSChildName; DisplayName=$_.DisplayName; DisplayVersion=$_.DisplayVersion; Publisher=$_.Publisher; InstallLocation=$_.InstallLocation; EstimatedSize=$_.EstimatedSize; InstallDate=$_.InstallDate; UninstallString=$_.UninstallString; QuietUninstallString=$_.QuietUninstallString; DisplayIcon=$_.DisplayIcon; SystemComponent=$_.SystemComponent; ParentKeyName=$_.ParentKeyName }
}
$pf = @(Get-ChildItem "$env:SystemRoot\\Prefetch\\*.pf" | ForEach-Object { [pscustomobject]@{ Name=$_.Name; Time=[int64]([DateTimeOffset]$_.LastWriteTime).ToUnixTimeMilliseconds() } })
[pscustomobject]@{ apps=@($apps); prefetch=$pf } | ConvertTo-Json -Depth 4 -Compress
`

export async function listWindowsPrograms(folderSize: (path: string) => number | null): Promise<ListedProgram[]> {
  const { stdout } = await run(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WIN_SCRIPT],
    { maxBuffer: 64 * 1024 * 1024, windowsHide: true, timeout: 60_000 }
  )
  const data = JSON.parse(stdout.replace(/^\uFEFF/, '')) as { apps?: RawProgram | RawProgram[]; prefetch?: unknown }
  const apps = Array.isArray(data.apps) ? data.apps : data.apps ? [data.apps] : []
  const pf = Array.isArray(data.prefetch) ? data.prefetch : data.prefetch ? [data.prefetch] : []
  const lastUsed = parsePrefetch(pf as { Name?: unknown; Time?: unknown }[])
  return parsePrograms(apps).map((p) => {
    const fromScan = p.info.installLocation ? folderSize(p.info.installLocation) : null
    const sizeBytes = fromScan ?? p.info.registrySizeBytes
    const { registrySizeBytes: _unused, ...rest } = p.info
    void _unused
    return {
      info: {
        ...rest,
        sizeBytes,
        sizeSource: fromScan !== null ? 'folder' : sizeBytes > 0 ? 'registry' : 'unknown',
        lastUsedAt: (p.exeName && lastUsed.get(p.exeName)) || null
      },
      action: { kind: 'command', command: p.uninstallString }
    }
  })
}

async function duKb(path: string): Promise<number> {
  try {
    const { stdout } = await run('du', ['-sk', path], { timeout: 60_000, maxBuffer: 1024 * 1024 })
    return Number.parseInt(stdout, 10) * 1024 || 0
  } catch {
    return 0
  }
}

async function lastUsedMac(path: string): Promise<number | null> {
  try {
    const { stdout } = await run('mdls', ['-name', 'kMDItemLastUsedDate', '-raw', path], { timeout: 10_000 })
    const t = Date.parse(stdout.trim().replace(' +0000', 'Z').replace(' ', 'T'))
    return Number.isFinite(t) ? t : null
  } catch {
    return null
  }
}

export async function listMacPrograms(): Promise<ListedProgram[]> {
  const dir = '/Applications'
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith('.app'))
  const out: ListedProgram[] = []
  for (const n of names) {
    const path = join(dir, n)
    const [size, last, st] = await Promise.all([duKb(path), lastUsedMac(path), stat(path).catch(() => null)])
    out.push({
      info: {
        id: `m${out.length}`,
        name: n.replace(/\.app$/, ''),
        version: '',
        publisher: '',
        installLocation: path,
        sizeBytes: size,
        sizeSource: size > 0 ? 'folder' : 'unknown',
        installedAt: st ? st.birthtimeMs : null,
        lastUsedAt: last
      },
      action: { kind: 'trash', path }
    })
  }
  return out
}
