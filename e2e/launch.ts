import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type ElectronApplication, type Page } from '@playwright/test'
import { _electron as electron } from '@playwright/test'

export interface LaunchedApp {
  app: ElectronApplication
  /** Closes the app and deletes its temporary profile. */
  close: () => Promise<void>
}

/**
 * Starts DiskSweep with a throw-away user profile so tests never share localStorage or settings.
 * A `profile` given by the test is kept on close, to check what survives a restart.
 */
export async function launchApp(profile?: string): Promise<LaunchedApp> {
  const userData = profile ?? mkdtempSync(join(tmpdir(), 'disksweep-e2e-'))
  const args = ['.', `--user-data-dir=${userData}`]
  // CI runners have no GPU: skip the GPU process instead of letting it fail (and flake) at startup.
  if (process.env['CI']) args.push('--no-sandbox', '--disable-gpu')
  // CI sometimes fails with ETXTBSY ("text file busy") right after the Electron binary was extracted: retry.
  let app: ElectronApplication | undefined
  for (let attempt = 1; !app; attempt++) {
    try {
      app = await electron.launch({ args })
    } catch (error) {
      if (attempt >= 4 || !String(error).includes('ETXTBSY')) throw error
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt))
    }
  }
  return {
    app,
    close: async () => {
      await app.close()
      if (!profile) rmSync(userData, { recursive: true, force: true })
    }
  }
}

const MB = 1024 * 1024

/**
 * A small, deterministic tree: `big` (6 MB, with a sub-folder), `medium` (3 MB), `small` (1.5 MB),
 * plus a few loose files. Sizes are distinct so the expected order is known.
 */
export function makeFixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'disksweep-e2e-tree-'))
  mkdirSync(join(root, 'big', 'inner'), { recursive: true })
  mkdirSync(join(root, 'medium'))
  mkdirSync(join(root, 'small'))
  writeFileSync(join(root, 'big', 'a.bin'), Buffer.alloc(4 * MB, 1))
  writeFileSync(join(root, 'big', 'inner', 'b.bin'), Buffer.alloc(2 * MB, 1))
  writeFileSync(join(root, 'medium', 'c.bin'), Buffer.alloc(3 * MB, 1))
  writeFileSync(join(root, 'small', 'd.bin'), Buffer.alloc(Math.floor(1.5 * MB), 1))
  writeFileSync(join(root, 'notes.txt'), 'hello')
  return root
}

export function removeFixture(root: string): void {
  rmSync(root, { recursive: true, force: true })
}

/** Scans `folder` through the real UI: the native folder picker is answered with it. */
export async function scanFolder(app: ElectronApplication, page: Page, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
  }, folder)
  await page.getByTestId('pick-folder').click()
  await expect(page.getByTestId('scan-status')).toBeVisible({ timeout: 30_000 })
}
