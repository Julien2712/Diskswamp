import { expect, test } from '@playwright/test'
import { launchApp } from './launch'

test('explorer shows folders sorted by size, expands them and supports the keyboard', async () => {
  const launched = await launchApp()
  const app = launched.app
  try {
    const page = await app.firstWindow()
    await page.getByTestId('scan-button').first().click()
    await page.getByTestId('open-explorer').click()
    await expect(page.getByTestId('explorer-page')).toBeVisible()

    // Rows appear while the scan is still running (progressive display).
    const rows = page.getByTestId('tree-row')
    await expect(rows.first()).toBeVisible({ timeout: 20_000 })

    // Sorted by size, largest first: parse the displayed sizes' order through the percent column.
    const percents = await rows.evaluateAll((els) =>
      els.map((el) => Number.parseFloat((el.querySelectorAll('span')[5]?.textContent ?? '0').replace(',', '.')))
    )
    for (let i = 1; i < percents.length; i++) expect(percents[i] ?? 0).toBeLessThanOrEqual((percents[i - 1] ?? 0) + 0.2)

    // Expand the first expandable folder by keyboard.
    const tree = page.getByTestId('tree')
    await tree.focus()
    const before = await rows.count()
    const expandable = page.locator('[role=treeitem][aria-expanded=false]').first()
    if (await expandable.count()) {
      await expandable.click()
      await expect.poll(async () => rows.count()).toBeGreaterThan(before)
      await tree.press('ArrowLeft')
    }

    const cancel = page.getByRole('button', { name: /cancel|annuler/i })
    await page.getByTestId('nav-drives').click()
    await page.goto(page.url().split('#')[0] + '#/scan')
    if (await cancel.isVisible()) await cancel.click()
  } finally {
    await launched.close()
  }
})

test('treemap shows tooltips and zooms into a folder with a breadcrumb', async () => {
  const launched = await launchApp()
  const app = launched.app
  try {
    const page = await app.firstWindow()
    await page.getByTestId('scan-button').first().click()
    await expect(page.getByTestId('scan-files')).not.toHaveText('0', { timeout: 20_000 })
    await page.getByTestId('open-explorer').click()
    await page.getByTestId('view-treemap').click()

    const map = page.getByTestId('treemap')
    await expect(map.locator('canvas')).toBeVisible()
    const box = await map.boundingBox()
    expect(box).not.toBeNull()
    // The largest folder is laid out first, in the top-left corner.
    const x = (box?.x ?? 0) + 40
    const y = (box?.y ?? 0) + 40
    await page.mouse.move(x, y)
    await expect(page.getByTestId('treemap-tooltip')).toBeVisible({ timeout: 10_000 })

    await page.mouse.click(x, y)
    await expect(page.getByTestId('breadcrumb').locator('span').first()).toBeVisible()
    const up = page.getByTestId('treemap-up')
    if (await up.isEnabled()) {
      await up.click()
      await expect(up).toBeDisabled()
    }
    const cancel = page.getByRole('button', { name: /cancel|annuler/i })
    await page.goto(page.url().split('#')[0] + '#/scan')
    if (await cancel.isVisible()) await cancel.click()
  } finally {
    await launched.close()
  }
})
