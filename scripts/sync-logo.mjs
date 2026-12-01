/* global console */
// Copies logo/ assets to where the app and the installers read them. Safe to run when files are missing.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const copies = [
  ['logo/logo.svg', 'src/renderer/src/assets/brand/logo.svg'],
  ['logo/icon.svg', 'src/renderer/src/assets/brand/icon.svg'],
  ['logo/icon.png', 'build/icon.png']
]
for (const [from, to] of copies) {
  const source = join(root, from)
  if (!existsSync(source)) continue
  mkdirSync(dirname(join(root, to)), { recursive: true })
  copyFileSync(source, join(root, to))
}

// No PNG icon provided: render one from the SVG (Playwright's Chromium), once.
const png = join(root, 'logo/icon.png')
const svg = join(root, 'logo/icon.svg')
if (!existsSync(png) && existsSync(svg)) {
  try {
    const { chromium } = await import('@playwright/test')
    const browser = await chromium.launch()
    const page = await browser.newPage({ viewport: { width: 512, height: 512 } })
    const markup = readFileSync(svg, 'utf8').replace('<svg ', '<svg width="512" height="512" ')
    await page.setContent(`<html><body style="margin:0;background:transparent">${markup}</body></html>`)
    mkdirSync(join(root, 'build'), { recursive: true })
    await page.screenshot({ path: join(root, 'build/icon.png'), omitBackground: true })
    await browser.close()
  } catch (error) {
    console.warn(String(error))
    console.warn('logo: could not render icon.png from icon.svg (provide logo/icon.png)')
  }
}
