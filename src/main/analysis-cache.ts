import type { ActiveScan } from './scanner/scan-manager'

/**
 * Remembers a result computed from a scan until the scanned tree changes. Opening a page again is
 * then immediate instead of walking hundreds of thousands of folders each time.
 */
export function cachedByTree<T>(compute: (scan: ActiveScan) => T): (scan: ActiveScan) => T {
  let last: { store: ActiveScan['store']; version: number; value: T } | null = null
  return (scan) => {
    if (last && last.store === scan.store && last.version === scan.store.version) return last.value
    const value = compute(scan)
    last = { store: scan.store, version: scan.store.version, value }
    return value
  }
}
