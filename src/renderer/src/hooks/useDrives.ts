import { useCallback, useEffect, useState } from 'react'
import type { DriveInfo } from '@shared/types'

export interface UseDrives {
  drives: DriveInfo[]
  loading: boolean
  error: boolean
  refresh: () => void
}

export function useDrives(): UseDrives {
  const [drives, setDrives] = useState<DriveInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    window.api
      .listDrives()
      .then((list) => {
        if (cancelled) return
        setDrives(list)
        setError(false)
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tick])

  const refresh = useCallback(() => {
    setLoading(true)
    setTick((n) => n + 1)
  }, [])

  return { drives, loading, error, refresh }
}
