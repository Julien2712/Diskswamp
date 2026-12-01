import { useEffect, useState } from 'react'
import type { ChildrenResult } from '@shared/scan'

const POLL_MS = 1000

/** Contents of one folder, refreshed every second while the scan runs. Remount (key) to reset. */
export function useChildren(
  scanId: number,
  nodeId: number,
  limit: number,
  running: boolean,
  revision: number
): ChildrenResult | null {
  const [result, setResult] = useState<{ nodeId: number; data: ChildrenResult } | null>(null)

  useEffect(() => {
    let cancelled = false
    const fetchOnce = (): void => {
      window.api
        .getChildren({ scanId, nodeId, limit })
        .then((data) => {
          if (!cancelled) setResult({ nodeId, data })
        })
        .catch(() => undefined)
    }
    fetchOnce()
    if (!running) return () => { cancelled = true }
    const timer = setInterval(fetchOnce, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [scanId, nodeId, limit, running, revision])

  // Never show another folder's data while the new one loads.
  return result && result.nodeId === nodeId ? result.data : null
}
