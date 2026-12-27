import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import type { StartupResult, StartupToggleRequest } from '@shared/startup'
import { listAutostart, setAutostartEnabled } from '../startup/linux'
import { KeptServices } from '../startup/kept-services'
import type { StartupTarget } from '../startup/parse'
import { listWindowsStartup, setWindowsStartupEnabled } from '../startup/windows'

type Known = { kind: 'win'; target: StartupTarget } | { kind: 'linux'; file: string }
let known = new Map<string, Known>()

export function registerStartupIpc(keptServicesPath: string): void {
  const kept = new KeptServices(keptServicesPath)
  ipcMain.handle(IPC.startupList, async (): Promise<StartupResult> => {
    const platform = process.platform
    if (platform === 'win32') {
      const list = await listWindowsStartup(await kept.list())
      known = new Map(list.map((x) => [x.item.id, { kind: 'win', target: x.target }]))
      return { supported: true, platform, items: list.map((x) => x.item) }
    }
    if (platform === 'linux') {
      const list = await listAutostart()
      known = new Map(list.map((x) => [x.item.id, { kind: 'linux', file: x.file }]))
      return { supported: true, platform, items: list.map((x) => x.item) }
    }
    return { supported: false, platform, items: [] }
  })

  ipcMain.handle(IPC.startupToggle, async (_event, request: StartupToggleRequest): Promise<void> => {
    const entry = typeof request?.id === 'string' ? known.get(request.id) : undefined
    if (!entry || typeof request.enabled !== 'boolean') throw new Error('Unknown startup item')
    if (entry.kind === 'win') {
      await setWindowsStartupEnabled(entry.target, request.enabled)
      if (entry.target.source === 'service') await kept.set(entry.target.path, !request.enabled)
    } else await setAutostartEnabled(entry.file, request.enabled)
  })
}
