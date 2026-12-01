import { expect, test } from '@playwright/test'
import { launchApp, makeFixture, removeFixture, scanFolder } from './launch'

test('categories page splits the scan by type and lists items', async () => {
  const root = makeFixture()
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    await scanFolder(launched.app, page, root)
    await page.getByTestId('nav-categories').click()
    await expect(page.getByTestId('categories-page')).toBeVisible()
    await expect(page.getByTestId('category-other')).toBeVisible()
    await page.getByTestId('category-other').click()
    await expect(page.getByTestId('category-item').first()).toBeVisible()
  } finally {
    await launched.close()
    removeFixture(root)
  }
})
