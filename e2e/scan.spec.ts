import { _electron as electron, expect, test } from '@playwright/test'

test('scans a drive with live progress, then cancels or finishes', async () => {
  const app = await electron.launch({ args: process.env['CI'] ? ['.', '--no-sandbox'] : ['.'] })
  try {
    const page = await app.firstWindow()
    await page.getByTestId('scan-button').first().click()
    await expect(page.getByTestId('scan-page')).toBeVisible()

    // Progress arrives while the scan is running.
    await expect(page.getByTestId('scan-files')).not.toHaveText('0', { timeout: 15_000 })

    const cancel = page.getByRole('button', { name: /cancel|annuler/i })
    if (await cancel.isVisible()) await cancel.click()
    await expect(page.getByTestId('scan-status')).toBeVisible({ timeout: 15_000 })
  } finally {
    await app.close()
  }
})
