import { spawn } from 'node:child_process'
import { ipcMain, shell } from 'electron'
import { IPC } from '@shared/ipc'
import type { ProgramsResult, UninstallRequest, UninstallResult } from '@shared/programs'
import { listMacPrograms, listWindowsPrograms, type ListedProgram } from '../programs/list'
import { splitCommand } from '../programs/parse'
import { getCurrentScan, isScanRunning } from './scan'

/** Programs from the last listing, by id. The renderer can only ever name an id, never a command. */
let known = new Map<string, ListedProgram>()

function folderSizeFromScan(path: string): number | null {
  const scan = getCurrentScan()
  if (!scan || isScanRunning()) return null
  const found = scan.store.resolve(path, process.platform === 'win32')
  return found && found.kind === 'dir' ? found.size : null
}

export function registerProgramsIpc(): void {
  ipcMain.handle(IPC.programsList, async (): Promise<ProgramsResult> => {
    const platform = process.platform
    if (platform !== 'win32' && platform !== 'darwin') return { supported: false, platform, programs: [] }
    const listed = platform === 'win32' ? await listWindowsPrograms(folderSizeFromScan) : await listMacPrograms()
    known = new Map(listed.map((p) => [p.info.id, p]))
    return { supported: true, platform, programs: listed.map((p) => p.info) }
  })

  ipcMain.handle(IPC.programsUninstall, async (_event, request: UninstallRequest): Promise<UninstallResult> => {
    const program = typeof request?.id === 'string' ? known.get(request.id) : undefined
    if (!program) throw new Error('Unknown program')
    if (program.action.kind === 'trash') {
      await shell.trashItem(program.action.path)
      return { started: true }
    }
    const cmd = splitCommand(program.action.command)
    if (!cmd) throw new Error('Invalid uninstall command')
    const child = spawn(cmd.file, cmd.args, { detached: true, stdio: 'ignore', windowsHide: false })
    child.on('error', () => undefined)
    child.unref()
    return { started: true }
  })
}
