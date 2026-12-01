import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('app starts, renders the home page and switches language', async () => {
  const launched = await launchApp()
  const app = launched.app
  try {
    const page = await app.firstWindow()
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
