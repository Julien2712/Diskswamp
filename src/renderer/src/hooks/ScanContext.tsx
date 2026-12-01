import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ScanProgress, ScanSummary, StartScanResult } from '@shared/scan'

export interface ScanState {
  scan: StartScanResult | null
  progress: ScanProgress | null
  summary: ScanSummary | null
  running: boolean
  error: boolean
  start: (rootPath: string) => Promise<void>
  cancel: () => void
  /** Increments when the scanned tree changed under the views (after a deletion). */
  revision: number
  bumpRevision: () => void
}

const ScanContext = createContext<ScanState | null>(null)

/** Holds the current scan above the router so progress and the result survive page changes. */
export function ScanProvider({ children }: { children: ReactNode }) {
  const [scan, setScan] = useState<StartScanResult | null>(null)
  const [progress, setProgress] = useState<ScanProgress | null>(null)
  const [summary, setSummary] = useState<ScanSummary | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const bumpRevision = useCallback(() => setRevision((n) => n + 1), [])

  useEffect(() => {
    const offProgress = window.api.onScanProgress((p) => {
      setProgress((prev) => (prev && p.scanId < prev.scanId ? prev : p))
    })
    const offDone = window.api.onScanDone((s) => {
      setSummary(s)
      setRunning(false)
    })
    return () => {
      offProgress()
      offDone()
    }
  }, [])

  const start = useCallback(async (rootPath: string) => {
    setError(false)
    setSummary(null)
    setProgress(null)
    setRunning(true)
    try {
      setScan(await window.api.startScan(rootPath))
    } catch {
      setRunning(false)
      setError(true)
    }
  }, [])

  const cancel = useCallback(() => {
    void window.api.cancelScan()
  }, [])

  const value = useMemo(
    () => ({ scan, progress, summary, running, error, start, cancel, revision, bumpRevision }),
    [scan, progress, summary, running, error, start, cancel, revision, bumpRevision]
  )
  return <ScanContext.Provider value={value}>{children}</ScanContext.Provider>
}

export function useScan(): ScanState {
  const ctx = useContext(ScanContext)
  if (!ctx) throw new Error('useScan must be used inside <ScanProvider>')
  return ctx
}
