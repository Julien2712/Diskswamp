import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('system tools pages open without a scan', async () => {
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    await page.getByTestId('nav-programs').click()
    // Windows/macOS list programs; other platforms explain that the tool is unavailable.
    await expect(page.getByTestId('programs-page').or(page.getByTestId('programs-unsupported'))).toBeVisible({ timeout: 60_000 })

    await page.getByTestId('nav-startup').click()
    await expect(page.getByTestId('startup-page').or(page.getByTestId('startup-unsupported'))).toBeVisible({ timeout: 60_000 })

    // the home tiles for system tools stay usable, analysis tiles wait for a scan
    await page.getByTestId('nav-drives').click()
    await expect(page.getByTestId('tool-programs')).not.toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByTestId('tool-compare')).toHaveAttribute('aria-disabled', 'true')
  } finally {
    await launched.close()
  }
})
