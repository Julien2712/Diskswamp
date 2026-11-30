import type { DiskSweepApi } from '../shared/ipc'

declare global {
  interface Window {
    api: DiskSweepApi
  }
}

export {}
