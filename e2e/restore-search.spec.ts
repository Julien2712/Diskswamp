import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp, makeFixture, removeFixture, scanFolder } from './launch'

test('the last scan is reopened after a restart, without scanning again', async () => {
  const root = makeFixture()
  const profile = mkdtempSync(join(tmpdir(), 'disksweep-e2e-profile-'))
  try {
    const first = await launchApp(profile)
    await scanFolder(first.app, await first.app.firstWindow(), root)
    await expect.poll(() => existsSync(join(profile, 'last-scan.bin')), { timeout: 20_000 }).toBe(true)
    await first.close()

    const second = await launchApp(profile)
    try {
      const page = await second.app.firstWindow()
      await expect(page.getByTestId('last-scan')).toBeVisible({ timeout: 20_000 })
      await page.getByTestId('nav-explorer').click()
      await expect(page.getByTestId('explorer-total')).toContainText('10.5')
      await expect(page.getByTestId('tree-row').first()).toContainText('big')
      // It is a real scan again: nothing earlier to compare with, and it can be run again.
      await page.getByTestId('nav-compare').click()
      await expect(page.getByTestId('compare-empty')).toBeVisible()
      await page.getByTestId('rescan').click()
      await expect(page.getByTestId('scan-status')).toBeVisible({ timeout: 30_000 })
    } finally {
      await second.close()
    }
  } finally {
    removeFixture(root)
    rmSync(profile, { recursive: true, force: true })
  }
})

test('Ctrl+K finds a file and opens the explorer on it, or jumps to a page', async () => {
  const root = makeFixture()
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    await scanFolder(launched.app, page, root)
    await page.keyboard.press('Control+k')
    await page.getByTestId('palette-input').fill('b.bin')
    await expect(page.getByTestId('palette-hit')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('palette')).toHaveCount(0)
    // b.bin sits in big/inner: both folders are opened and the file is selected.
    await expect(page.locator('[data-testid=tree-row][aria-selected=true]')).toContainText('b.bin')

    await page.keyboard.press('Control+k')
    await page.getByTestId('palette-input').fill('dupli')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('duplicates-start')).toBeVisible()
  } finally {
    await launched.close()
    removeFixture(root)
  }
})
