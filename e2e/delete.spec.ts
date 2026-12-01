import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { DiskSweepApi } from '../src/shared/ipc'
import { launchApp, makeFixture, removeFixture, scanFolder } from './launch'

test('deleting a folder: confirmation, permanent acknowledgement, tree update', async () => {
  const root = makeFixture()
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    await scanFolder(launched.app, page, root)
    await page.getByTestId('open-explorer').click()

    const rows = page.getByTestId('tree-row')
    await expect(rows.filter({ hasText: 'medium' })).toBeVisible()

    // Cancel keeps everything.
    await rows.filter({ hasText: 'medium' }).click({ button: 'right' })
    await page.getByTestId('menu-permanent').click()
    await expect(page.getByTestId('confirm-dialog')).toBeVisible()
    await expect(page.getByTestId('confirm-ok')).toBeDisabled() // needs the acknowledgement
    await page.getByTestId('confirm-cancel').click()
    expect(existsSync(join(root, 'medium'))).toBe(true)

    // Confirm: folder gone from disk and from the list, success toast shown, totals updated.
    await rows.filter({ hasText: 'medium' }).click({ button: 'right' })
    await page.getByTestId('menu-permanent').click()
    await page.getByTestId('understand-checkbox').check()
    await page.getByTestId('confirm-ok').click()
    await expect(page.getByTestId('toast').first()).toHaveAttribute('data-kind', 'success')
    await expect(rows.filter({ hasText: 'medium' })).toHaveCount(0)
    expect(existsSync(join(root, 'medium'))).toBe(false)
    expect(existsSync(join(root, 'big', 'a.bin'))).toBe(true)
    await expect(page.getByTestId('explorer-total')).toContainText('7.5')

    // Delete key on a folder opens the (non permanent) confirmation.
    await rows.filter({ hasText: '1.5' }).first().click()
    await page.getByTestId('tree').press('Delete')
    await expect(page.getByTestId('confirm-dialog')).toBeVisible()
    await expect(page.getByTestId('understand-checkbox')).toHaveCount(0)
    await page.getByTestId('confirm-cancel').click()
    expect(existsSync(join(root, 'small'))).toBe(true)
  } finally {
    await launched.close()
    removeFixture(root)
  }
})

test('the main process refuses to delete anything outside a scan', async () => {
  const root = makeFixture()
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    // Ask the main process directly, as a compromised renderer would.
    const outcome = await page.evaluate(async (folder) => {
      const api = (globalThis as unknown as { api: DiskSweepApi }).api
      await api.startScan(folder)
      return api.deleteItems({ scanId: 999, paths: [folder], permanent: true }).then(() => 'resolved', () => 'rejected')
    }, root)
    expect(outcome).toBe('rejected')
    expect(existsSync(root)).toBe(true)
  } finally {
    await launched.close()
    removeFixture(root)
  }
})
