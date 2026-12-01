import { homedir } from 'node:os'
import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import type { InsightsRequest, InsightsResult } from '@shared/insights'
import { computeInsights, DEFAULT_LIMITS } from '../insights/insights'
import type { Platform } from '../insights/caches-catalog'
import { getCurrentScan } from './scan'

const PLATFORMS: Platform[] = ['win32', 'darwin', 'linux']

export function registerInsightsIpc(): void {
  ipcMain.handle(IPC.insightsGet, (_event, request: InsightsRequest): InsightsResult => {
    const scan = getCurrentScan()
    if (!scan || scan.scanId !== request.scanId) throw new Error('No such scan')
    const platform = PLATFORMS.find((p) => p === process.platform) ?? 'linux'
    return computeInsights(scan.store, { platform, homeDir: homedir(), env: process.env, now: Date.now(), ...DEFAULT_LIMITS })
  })
}
