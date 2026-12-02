import { readdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { StartupItem } from '@shared/startup'
import { recogniseProgram } from './known'
import { parseDesktopEntry, setDesktopHidden } from './parse'

export function autostartDir(): string {
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'autostart')
}

export async function listAutostart(dir = autostartDir()): Promise<{ item: StartupItem; file: string }[]> {
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith('.desktop')).sort()
  const out: { item: StartupItem; file: string }[] = []
  for (const f of files) {
    const file = join(dir, f)
    const text = await readFile(file, 'utf8').catch(() => '')
    const entry = parseDesktopEntry(text)
    const name = entry.name || f.replace(/\.desktop$/, '')
    out.push({
      file,
      item: { id: `a${out.length}`, name, command: entry.exec, source: 'autostart', enabled: !entry.hidden, known: recogniseProgram(name, entry.exec), needsAdmin: false }
    })
  }
  return out
}

export async function setAutostartEnabled(file: string, enabled: boolean): Promise<void> {
  const text = await readFile(file, 'utf8')
  await writeFile(file, setDesktopHidden(text, !enabled), 'utf8')
}
