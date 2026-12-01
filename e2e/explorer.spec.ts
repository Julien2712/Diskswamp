import { expect, test } from '@playwright/test'
import { launchApp, makeFixture, removeFixture, scanFolder } from './launch'

test('explorer lists folders sorted by size, expands them and supports the keyboard', async () => {
  const root = makeFixture()
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    await scanFolder(launched.app, page, root)
    await page.getByTestId('open-explorer').click()
    await expect(page.getByTestId('explorer-page')).toBeVisible()

    const rows = page.getByTestId('tree-row')
    await expect(rows.first()).toBeVisible()
    // Largest first: big (6 MB), medium (3 MB), small (1.5 MB), then the 5-byte loose file bucket.
    const names = await rows.evaluateAll((els) => els.map((el) => el.querySelector('[data-testid=row-name]')?.textContent ?? ''))
    expect(names.slice(0, 3)).toEqual(['big', 'medium', 'small'])
    await expect(page.getByTestId('explorer-total')).toContainText('10.5')

    // Expand `big` with the mouse: its children appear right below, still sorted.
    await rows.filter({ hasText: 'big' }).first().click()
    await expect(rows.filter({ hasText: 'a.bin' })).toBeVisible()
    await expect(rows.filter({ hasText: 'inner' })).toBeVisible()

    // Keyboard: collapse with ArrowLeft, expand again with ArrowRight.
    const tree = page.getByTestId('tree')
    await tree.focus()
    await tree.press('Home')
    await tree.press('ArrowLeft')
    await expect(rows.filter({ hasText: 'a.bin' })).toHaveCount(0)
    await tree.press('ArrowRight')
    await expect(rows.filter({ hasText: 'a.bin' })).toBeVisible()
  } finally {
    await launched.close()
    removeFixture(root)
  }
})

test('treemap shows tooltips and zooms into a folder with a breadcrumb', async () => {
  const root = makeFixture()
  const launched = await launchApp()
  try {
    const page = await launched.app.firstWindow()
    await scanFolder(launched.app, page, root)
    await page.getByTestId('open-explorer').click()
    await page.getByTestId('view-treemap').click()

    const map = page.getByTestId('treemap')
    await expect(map.locator('canvas')).toBeVisible()
    const box = await map.boundingBox()
    expect(box).not.toBeNull()
    // The largest folder (`big`) is laid out first, in the top-left corner.
    const x = (box?.x ?? 0) + 40
    const y = (box?.y ?? 0) + 40
    await page.mouse.move(x, y)
    await expect(page.getByTestId('treemap-tooltip')).toContainText('big')

    await page.mouse.click(x, y)
    const crumbs = page.getByTestId('breadcrumb')
    await expect(crumbs).toContainText('big')
    await expect(page.getByTestId('treemap-up')).toBeEnabled()

    await page.getByTestId('treemap-up').click()
    await expect(page.getByTestId('treemap-up')).toBeDisabled()
    await expect(crumbs).not.toContainText('big')
  } finally {
    await launched.close()
    removeFixture(root)
  }
})
