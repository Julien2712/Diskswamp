import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import type { CategoriesRequest, CategoriesResult } from '@shared/categories'
import { categorize } from '../categories/categorize'
import { cachedByTree } from '../analysis-cache'
import { getCurrentScan, onScanReady } from './scan'

const categoriesOf = cachedByTree((scan) => categorize(scan.store))

export function registerCategoriesIpc(): void {
  ipcMain.handle(IPC.categoriesGet, (_event, request: CategoriesRequest): CategoriesResult => {
    const scan = getCurrentScan()
    if (!scan || scan.scanId !== request.scanId) throw new Error('No such scan')
    return categoriesOf(scan)
  })
  onScanReady((scan) => void categoriesOf(scan))
}
