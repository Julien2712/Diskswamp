import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import type { CategoriesRequest, CategoriesResult } from '@shared/categories'
import { categorize } from '../categories/categorize'
import { getCurrentScan } from './scan'

export function registerCategoriesIpc(): void {
  ipcMain.handle(IPC.categoriesGet, (_event, request: CategoriesRequest): CategoriesResult => {
    const scan = getCurrentScan()
    if (!scan || scan.scanId !== request.scanId) throw new Error('No such scan')
    return categorize(scan.store)
  })
}
