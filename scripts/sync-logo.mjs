/* global console */
// Copies logo/ assets to where the app and the installers read them. Safe to run when files are missing.
// Accepted names: logo.svg, icone.svg / icon.svg, icone.png / icon.png.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const first = (...names) => names.map((n) => join(root, 'logo', n)).find((p) => existsSync(p))
const targets = [
  [first('logo.svg'), 'src/renderer/src/assets/brand/logo.svg'],
  [first('icone.svg', 'icon.svg'), 'src/renderer/src/assets/brand/icon.svg'],
  [first('icone.png', 'icon.png'), 'build/icon.png']
]
for (const [source, to] of targets) {
  if (!source) {
    console.warn(`logo: nothing to copy to ${to}`)
    continue
  }
  mkdirSync(dirname(join(root, to)), { recursive: true })
  copyFileSync(source, join(root, to))
}
