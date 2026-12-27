import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, session, shell } from 'electron'
import { IPC, type AppInfo } from '@shared/ipc'
import { registerDrivesIpc } from './ipc/drives'
import { registerScanIpc } from './ipc/scan'
import scanWorkerPath from './scanner/scan-worker?modulePath'
import mftWorkerPath from './scanner/mft/mft-worker?modulePath'
import { registerElevateIpc } from './ipc/elevate'
import { registerCategoriesIpc } from './ipc/categories'
import { registerDuplicatesIpc } from './ipc/duplicates'
import { registerProgramsIpc } from './ipc/programs'
import { checkForUpdate } from './update/update'
import { registerStartupIpc } from './ipc/startup'
import { registerSnapshotsIpc } from './ipc/snapshots'
import { registerInsightsIpc } from './ipc/insights'
import { registerItemsIpc } from './ipc/items'

// Directory stats go through libuv's threadpool: a larger pool keeps many workers busy.
process.env['UV_THREADPOOL_SIZE'] ??= '32'

let mainWindow: BrowserWindow | null = null

const isDev = !app.isPackaged && process.env['ELECTRON_RENDERER_URL'] !== undefined

// 100% local: forbid any remote content in production.
const PROD_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
  "connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'DiskSweep',
    autoHideMenuBar: true,
    icon: join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => win.show())

  // Never navigate away or open new windows inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (isDev && devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

function registerIpc(): void {
  ipcMain.handle(
    IPC.appInfo,
    (): AppInfo => ({ name: app.getName(), version: app.getVersion(), platform: process.platform })
  )
  ipcMain.handle(IPC.updateCheck, () => checkForUpdate(app.getVersion()))
  registerDrivesIpc()
  registerScanIpc(() => mainWindow, scanWorkerPath, mftWorkerPath, join(app.getPath('userData'), 'last-scan.bin'))
  registerElevateIpc()
  registerItemsIpc()
  registerInsightsIpc()
  registerCategoriesIpc()
  registerDuplicatesIpc(() => mainWindow)
  registerProgramsIpc()
  registerStartupIpc(join(app.getPath('userData'), 'disabled-services.json'))
  registerSnapshotsIpc(join(app.getPath('userData'), 'snapshots'))
}

void app.whenReady().then(() => {
  if (!isDev) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [PROD_CSP]
        }
      })
    })
  }
  registerIpc()
  mainWindow = createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
