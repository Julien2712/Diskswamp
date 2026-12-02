import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp, makeFixture, removeFixture, scanFolder } from './launch'

test('duplicates page finds identical files and keeps one copy when deleting', async () => {
  const root = makeFixture()
  mkdirSync(join(root, 'copies'))
  // Same 3 MB content as medium/c.bin in the fixture (filled with byte 1).
  writeFileSync(join(root, 'copies', 'c-copy.bin'), Buffer.alloc(3 * 1024 * 1024, 1))
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    await scanFolder(launched.app, page, root)
    await page.getByTestId('nav-duplicates').click()
    await page.getByTestId('duplicates-start').click()
    await expect(page.getByTestId('duplicate-group').first()).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('keep-oldest').click()
    const checks = page.getByTestId('duplicate-check')
    // Two copies: one is selected for deletion, the other is kept (checkbox locked).
    await expect(checks).toHaveCount(2)
    expect(await checks.evaluateAll((els) => els.filter((e) => (e as { checked: boolean }).checked).length)).toBe(1)
    expect(await checks.evaluateAll((els) => els.filter((e) => (e as { disabled: boolean }).disabled).length)).toBe(1)
    await page.getByTestId('duplicates-delete').click()
    await expect(page.getByTestId('confirm-dialog')).toBeVisible()
    await page.getByTestId('confirm-cancel').click()
    expect(existsSync(join(root, 'copies', 'c-copy.bin')) || existsSync(join(root, 'medium', 'c.bin'))).toBe(true)
  } finally {
    await launched.close()
    removeFixture(root)
  }
})
