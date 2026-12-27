import { expect, test } from '@playwright/test'
import { launchApp, makeFixture, removeFixture, scanFolder } from './launch'

test('insights page lists big files and trashes through the confirmation', async () => {
  const root = makeFixture()
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    await scanFolder(launched.app, page, root)
    await page.getByTestId('nav-insights').click()
    await expect(page.getByTestId('insights-page')).toBeVisible()
    await page.getByTestId('insights-tab-files').click()
    await expect(page.getByTestId('insights-files').getByTestId('insight-row').first()).toContainText('a.bin')
    await page.getByTestId('insights-files').getByTestId('insight-trash').first().click()
    await expect(page.getByTestId('confirm-dialog')).toBeVisible()
    await page.getByTestId('confirm-cancel').click()
    await expect(page.getByTestId('confirm-dialog')).toHaveCount(0)
  } finally {
    await launched.close()
    removeFixture(root)
  }
})
