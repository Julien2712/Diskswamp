import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, type ElectronApplication } from '@playwright/test'

export interface LaunchedApp {
  app: ElectronApplication
  /** Closes the app and deletes its temporary profile. */
  close: () => Promise<void>
}

/** Starts DiskSweep with a throw-away user profile so tests never share localStorage or settings. */
export async function launchApp(): Promise<LaunchedApp> {
  const userData = mkdtempSync(join(tmpdir(), 'disksweep-e2e-'))
  const args = ['.', `--user-data-dir=${userData}`]
  if (process.env['CI']) args.push('--no-sandbox')
  const app = await electron.launch({ args })
  return {
    app,
    close: async () => {
      await app.close()
      rmSync(userData, { recursive: true, force: true })
    }
  }
}
