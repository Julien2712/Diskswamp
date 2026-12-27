import { useEffect, useState } from 'react'
import type { TreemapResult } from '@shared/scan'

const POLL_MS = 1000

/** Nested contents of one folder, refreshed every second while the scan runs. */
export function useTreemap(scanId: number, nodeId: number, enabled: boolean, running: boolean, revision: number): TreemapResult | null {
  const [result, setResult] = useState<{ nodeId: number; data: TreemapResult } | null>(null)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    const fetchOnce = (): void => {
      window.api.getTreemap({ scanId, nodeId }).then(
        (data) => { if (!cancelled) setResult({ nodeId, data }) },
        () => undefined
      )
    }
    fetchOnce()
    const timer = running ? setInterval(fetchOnce, POLL_MS) : undefined
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [scanId, nodeId, enabled, running, revision])

  // Never show another folder's data while the new one loads.
  return result && result.nodeId === nodeId ? result.data : null
}
