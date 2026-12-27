import { homedir } from 'node:os'
import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import type { InsightsRequest, InsightsResult } from '@shared/insights'
import { computeInsights, DEFAULT_LIMITS } from '../insights/insights'
import type { Platform } from '../insights/caches-catalog'
import { cachedByTree } from '../analysis-cache'
import { getCurrentScan, onScanReady } from './scan'

const PLATFORMS: Platform[] = ['win32', 'darwin', 'linux']

const insightsOf = cachedByTree((scan) => {
  const platform = PLATFORMS.find((p) => p === process.platform) ?? 'linux'
  return computeInsights(scan.store, { platform, homeDir: homedir(), env: process.env, now: Date.now(), ...DEFAULT_LIMITS })
})

export function registerInsightsIpc(): void {
  ipcMain.handle(IPC.insightsGet, (_event, request: InsightsRequest): InsightsResult => {
    const scan = getCurrentScan()
    if (!scan || scan.scanId !== request.scanId) throw new Error('No such scan')
    return insightsOf(scan)
  })
  onScanReady((scan) => void insightsOf(scan))
}
