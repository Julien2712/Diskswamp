import { describe, expect, it } from 'vitest'
import { exeNameFrom, parseInstallDate, parsePrefetch, parsePrograms, splitCommand } from '../src/main/programs/parse'

describe('programs parsing', () => {
  it('keeps user programs and drops system components, updates and duplicates', () => {
    const list = parsePrograms([
      { key: 'a', DisplayName: 'Steam', DisplayVersion: '1', UninstallString: '"C:\\Steam\\uninstall.exe"', EstimatedSize: 100, DisplayIcon: 'C:\\Steam\\steam.exe,0', InstallDate: '20240315' },
      { key: 'b', DisplayName: 'Hidden', UninstallString: 'x', SystemComponent: 1 },
      { key: 'c', DisplayName: 'Update for Windows', UninstallString: 'x' },
      { key: 'd', DisplayName: 'Steam', DisplayVersion: '1', UninstallString: 'y' },
      { key: 'e', DisplayName: 'No uninstaller' },
      { key: 'f', DisplayName: 'Patch', UninstallString: 'x', ParentKeyName: 'Parent' }
    ])
    expect(list).toHaveLength(1)
    expect(list[0]?.info.registrySizeBytes).toBe(100 * 1024)
    expect(list[0]?.exeName).toBe('steam.exe')
    expect(list[0]?.info.installedAt).toBe(Date.UTC(2024, 2, 15))
  })

  it('parses dates, icons and prefetch', () => {
    expect(parseInstallDate('garbage')).toBeNull()
    expect(exeNameFrom('"C:\\A\\unins000.exe"', '')).toBe('')
    expect(exeNameFrom('C:\\A\\app.exe,-3', '')).toBe('app.exe')
    const map = parsePrefetch([{ Name: 'APP.EXE-1A2B3C4D.pf', Time: 5 }, { Name: 'APP.EXE-FFFFFFFF.pf', Time: 9 }, { Name: 'x.txt', Time: 1 }])
    expect(map.get('app.exe')).toBe(9)
    expect(map.size).toBe(1)
  })

  it('splits uninstall command lines', () => {
    expect(splitCommand('"C:\\P F\\un.exe" /S "a b"')).toEqual({ file: 'C:\\P F\\un.exe', args: ['/S', 'a b'] })
    expect(splitCommand('MsiExec.exe /X{ABC}')).toEqual({ file: 'MsiExec.exe', args: ['/X{ABC}'] })
    expect(splitCommand('  ')).toBeNull()
  })
})
