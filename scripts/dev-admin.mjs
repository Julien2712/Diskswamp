/* global console, process */
// Windows: opens an elevated terminal running `npm run dev`, so the app starts as administrator.
import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'win32') {
  console.error('dev:admin is for Windows. On macOS/Linux just run `npm run dev`.')
  process.exit(1)
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const command = `Set-Location -LiteralPath '${root.replace(/'/g, "''")}'; npm run dev`
spawn('powershell.exe', ['-NoProfile', '-Command', 'Start-Process', 'powershell.exe', '-Verb', 'RunAs', '-ArgumentList', `'-NoExit','-Command','${command.replace(/'/g, "''")}'`], {
  stdio: 'inherit'
})
