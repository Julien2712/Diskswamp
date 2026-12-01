import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { DiskSweepApi } from '../src/shared/ipc'
import { launchApp } from './launch'

function makeTree(): string {
  const root = mkdtempSync(join(tmpdir(), 'disksweep-e2e-tree-'))
  mkdirSync(join(root, 'photos'))
  writeFileSync(join(root, 'photos', 'holiday.raw'), Buffer.alloc(3 * 1024 * 1024, 1))
  writeFileSync(join(root, 'archive.bin'), Buffer.alloc(6 * 1024 * 1024, 2))
  writeFileSync(join(root, 'notes.txt'), 'hello')
  return root
}

test('deleting a file: confirmation, permanent acknowledgement, tree update', async () => {
  const root = makeTree()
  const launched = await launchApp()
  try {
    const { app } = launched
    // Native dialogs cannot be driven: answer the folder picker with our fixture folder.
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as typeof dialog.showOpenDialog
    }, root)
    const page = await app.firstWindow()
    await page.getByTestId('pick-folder').click()
    await expect(page.getByTestId('scan-status')).toBeVisible({ timeout: 20_000 })
    await page.getByTestId('open-explorer').click()

    const rows = page.getByTestId('tree-row')
    await expect(rows.filter({ hasText: 'archive.bin' })).toBeVisible()
    await expect(page.getByTestId('explorer-total')).toContainText('9')

    // Cancel keeps everything.
    await rows.filter({ hasText: 'archive.bin' }).click({ button: 'right' })
    await page.getByTestId('menu-permanent').click()
    await expect(page.getByTestId('confirm-dialog')).toBeVisible()
    await expect(page.getByTestId('confirm-ok')).toBeDisabled() // needs the acknowledgement
    await page.getByTestId('confirm-cancel').click()
    expect(existsSync(join(root, 'archive.bin'))).toBe(true)

    // Confirm: file gone from disk and from the list, success toast shown.
    await rows.filter({ hasText: 'archive.bin' }).click({ button: 'right' })
    await page.getByTestId('menu-permanent').click()
    await page.getByTestId('understand-checkbox').check()
    await page.getByTestId('confirm-ok').click()
    await expect(page.getByTestId('toast').first()).toHaveAttribute('data-kind', 'success')
    await expect(rows.filter({ hasText: 'archive.bin' })).toHaveCount(0)
    expect(existsSync(join(root, 'archive.bin'))).toBe(false)
    expect(existsSync(join(root, 'photos', 'holiday.raw'))).toBe(true)

    // Delete key on a folder opens the (non permanent) confirmation.
    await rows.filter({ hasText: 'photos' }).click()
    await page.getByTestId('tree').press('Delete')
    await expect(page.getByTestId('confirm-dialog')).toBeVisible()
    await expect(page.getByTestId('understand-checkbox')).toHaveCount(0)
    await page.getByTestId('confirm-cancel').click()
    expect(existsSync(join(root, 'photos'))).toBe(true)
  } finally {
    await launched.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('a protected location can never be deleted from the app', async () => {
  const root = makeTree()
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    // Ask the main process directly, as a compromised renderer would: nothing outside a scan is touched.
    const outcome = await page.evaluate(async (folder) => {
      const api = (globalThis as unknown as { api: DiskSweepApi }).api
      await api.startScan(folder)
      return api.deleteItems({ scanId: 999, paths: ['/'], permanent: true }).then(() => 'resolved', () => 'rejected')
    }, root)
    expect(outcome).toBe('rejected')
    expect(existsSync(root)).toBe(true)
  } finally {
    await launched.close()
    rmSync(root, { recursive: true, force: true })
  }
})
