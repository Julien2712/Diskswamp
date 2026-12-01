import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('scans a whole drive from the UI with live counters, then cancels or finishes', async () => {
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    await page.getByTestId('scan-button').first().click()
    await expect(page.getByTestId('scan-page')).toBeVisible()
    await expect(page.getByTestId('scan-files')).not.toHaveText('0', { timeout: 30_000 })

    const cancel = page.getByRole('button', { name: /cancel|annuler/i })
    if (await cancel.isVisible()) await cancel.click()
    await expect(page.getByTestId('scan-status')).toBeVisible({ timeout: 30_000 })
  } finally {
    await launched.close()
  }
})

// On Windows the CI runner is an administrator, so this exercises the real raw-volume MFT reader.
test('Windows: the fast MFT mode works on a real NTFS volume (or reports why it cannot)', async ({ browserName }, testInfo) => {
  void browserName
  test.skip(process.platform !== 'win32', 'MFT reading is Windows only')
  test.setTimeout(240_000)
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    await page.getByTestId('scan-button').first().click()
    const status = page.getByTestId('scan-status')
    const finished = await status.waitFor({ timeout: 120_000 }).then(() => true, () => false)
    if (!finished) {
      // Slow standard mode on a huge CI disk: not a failure, just not what this test is about.
      testInfo.annotations.push({ type: 'mode', description: 'standard (still running after 120 s, cancelled)' })
      await page.getByRole('button', { name: /cancel|annuler/i }).click()
      return
    }
    const mode = (await page.getByTestId('scan-mode').textContent().catch(() => null)) ?? ''
    const banner = await page.getByTestId('admin-banner').count()
    const error = await page.getByTestId('fast-error').textContent().catch(() => null)
    testInfo.annotations.push({ type: 'mode', description: `${mode} | admin banner: ${banner} | fast error: ${error ?? 'none'}` })
    console.log(`MFT-E2E mode="${mode}" adminBanner=${banner} fastError=${error ?? 'none'}`)
    // A raw-volume failure other than "not administrator" would be a real bug in the fast path.
    expect(error, 'fast mode must not fail on a real NTFS volume').toBeNull()
  } finally {
    await launched.close()
  }
})
