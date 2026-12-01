import { execFile } from 'node:child_process'
import { app, ipcMain } from 'electron'
import { IPC } from '@shared/ipc'

/** Builds the PowerShell snippet; the exe/args travel through env vars so nothing is interpolated. */
export const ELEVATE_SCRIPT =
  'if ($env:DISKSWEEP_ARGS) { Start-Process -FilePath $env:DISKSWEEP_EXE -ArgumentList $env:DISKSWEEP_ARGS -Verb RunAs } ' +
  'else { Start-Process -FilePath $env:DISKSWEEP_EXE -Verb RunAs }'

export function quoteArgs(args: string[]): string {
  return args.map((a) => `"${a.replace(/"/g, '\\"')}"`).join(' ')
}

/** Windows only: relaunches the app through the UAC prompt, then quits this instance. */
export function registerElevateIpc(): void {
  ipcMain.handle(IPC.relaunchAsAdmin, (): Promise<boolean> => {
    // In `npm run dev` the renderer is served by the dev server owned by this process: quitting would blank the new window.
    if (process.platform !== 'win32' || !app.isPackaged) return Promise.resolve(false)
    return new Promise((resolve) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', ELEVATE_SCRIPT],
        {
          windowsHide: true,
          env: {
            ...process.env,
            DISKSWEEP_EXE: process.execPath,
            DISKSWEEP_ARGS: quoteArgs(process.argv.slice(1))
          }
        },
        (error) => {
          if (error) {
            resolve(false) // UAC prompt refused or PowerShell unavailable
            return
          }
          resolve(true)
          app.quit()
        }
      )
    })
  })
}
