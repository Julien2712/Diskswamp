import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('app starts, lists drives and switches language', async () => {
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    await expect(page.getByTestId('app-title')).toHaveText('DiskSweep')
    await expect(page.getByTestId('app-version')).toBeVisible()
    await expect(page.getByTestId('drive-card').first()).toBeVisible()

    await page.getByTestId('language-select').selectOption('fr')
    await expect(page.getByTestId('home-title')).toHaveText('Vos disques')

    await page.getByTestId('language-select').selectOption('en')
    await expect(page.getByTestId('home-title')).toHaveText('Your drives')
  } finally {
    await launched.close()
  }
})
