import { useCallback, useEffect, useState } from 'react'

const memory = new Map<string, unknown>()

export interface Cached<T> {
  data: T | null
  failed: boolean
  /** True while newer data is being fetched behind what is shown. */
  refreshing: boolean
  reload: () => void
  update: (change: (current: T) => T) => void
}

/**
 * For slow system queries (installed programs, startup items): shows the last answer at once when
 * the page is opened again, and refreshes it in the background.
 */
export function useCached<T>(key: string, fetcher: () => Promise<T>): Cached<T> {
  const [data, setData] = useState<T | null>(() => (memory.get(key) as T | undefined) ?? null)
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(true)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let active = true
    fetcher().then(
      (value) => {
        memory.set(key, value)
        if (active) { setData(value); setFailed(false); setRefreshing(false) }
      },
      () => { if (active) { setFailed(true); setRefreshing(false) } }
    )
    return () => { active = false }
  }, [key, fetcher, tick])

  const reload = useCallback(() => { setRefreshing(true); setTick((n) => n + 1) }, [])
  const update = useCallback((change: (current: T) => T) => {
    setData((current) => {
      if (current === null) return current
      const next = change(current)
      memory.set(key, next)
      return next
    })
  }, [key])
  return { data, failed: failed && data === null, refreshing, reload, update }
}
