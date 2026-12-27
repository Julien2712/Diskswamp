import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { KeptServices } from '../src/main/startup/kept-services'
import { recogniseProgram } from '../src/main/startup/known'
import { listAutostart, setAutostartEnabled } from '../src/main/startup/linux'
import { isApprovedEnabled, parseDesktopEntry, parseStartup, setDesktopHidden } from '../src/main/startup/parse'

describe('startup', () => {
  it('reads the StartupApproved flag', () => {
    expect(isApprovedEnabled([2, 0, 0, 0])).toBe(true)
    expect(isApprovedEnabled([6, 0])).toBe(true)
    expect(isApprovedEnabled([3, 0, 0, 0])).toBe(false)
    expect(isApprovedEnabled(null)).toBe(true)
  })

  it('parses and recognises items, dedupes, flags admin needs', () => {
    const parsed = parseStartup([
      { source: 'registry', scope: 'user', name: 'Spotify', command: 'C:\\Spotify.exe', approved: [3, 0] },
      { source: 'registry', scope: 'user', name: 'Spotify', command: 'C:\\Spotify.exe' },
      { source: 'registry', scope: 'machine', name: 'RtkAudUService', command: 'x' },
      { source: 'service', name: 'FooSvc', state: 'Auto', path: 'FooSvc' },
      { source: 'task', name: 'Updater', state: 'Disabled', path: '\\Vendor\\' },
      { source: 'bogus', name: 'Nope' }
    ])
    expect(parsed).toHaveLength(4)
    expect(parsed[0]?.item).toMatchObject({ known: 'spotify', enabled: false, needsAdmin: false })
    expect(parsed[1]?.item).toMatchObject({ known: 'realtek', needsAdmin: true })
    expect(parsed[3]?.item.enabled).toBe(false)
    expect(recogniseProgram('Foo', 'bar')).toBeNull()
  })

  it('gives an item the same id whatever its position in the list', () => {
    const a = { source: 'registry', scope: 'user', name: 'A', command: 'a' }
    const b = { source: 'registry', scope: 'user', name: 'B', command: 'b' }
    expect(parseStartup([a, b])[1]?.item.id).toBe(parseStartup([b])[0]?.item.id)
    expect(parseStartup([a, b])[0]?.item.id).not.toBe(parseStartup([b])[0]?.item.id)
  })

  it('remembers which services were turned off', async () => {
    const kept = new KeptServices(join(await mkdtemp(join(tmpdir(), 'ds-kept-')), 'x', 'kept.json'))
    expect(await kept.list()).toEqual([])
    await kept.set('FooSvc', true)
    await kept.set('BarSvc', true)
    await kept.set('FooSvc', false)
    expect(await kept.list()).toEqual(['BarSvc'])
  })

  it('round-trips .desktop Hidden flag', async () => {
    const text = '[Desktop Entry]\nName=My App\nExec=/usr/bin/app --x\n'
    expect(parseDesktopEntry(text)).toEqual({ name: 'My App', exec: '/usr/bin/app --x', hidden: false })
    const hidden = setDesktopHidden(text, true)
    expect(parseDesktopEntry(hidden).hidden).toBe(true)
    expect(parseDesktopEntry(setDesktopHidden(hidden, false)).hidden).toBe(false)

    const dir = await mkdtemp(join(tmpdir(), 'ds-autostart-'))
    await writeFile(join(dir, 'a.desktop'), text)
    const [entry] = await listAutostart(dir)
    expect(entry?.item).toMatchObject({ name: 'My App', enabled: true, source: 'autostart' })
    await setAutostartEnabled(entry!.file, false)
    expect((await listAutostart(dir))[0]?.item.enabled).toBe(false)
    expect(await readFile(entry!.file, 'utf8')).toContain('Hidden=true')
  })
})
