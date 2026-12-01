import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChildrenResult } from '@shared/scan'

const CHILD_LIMIT = 500
const POLL_MS = 1000

export interface UseTree {
  children: ReadonlyMap<number, ChildrenResult>
  expanded: ReadonlySet<number>
  toggle: (nodeId: number) => void
  collapse: (nodeId: number) => void
  /** Expands every folder of a root-to-folder path so the list shows where the treemap is zoomed. */
  expandPath: (nodeIds: number[]) => void
  expand: (nodeId: number) => void
  refresh: () => void
}

/**
 * Lazily loads folder contents from the main process. Mount it with `key={scanId}`. While the scan is running the expanded
 * folders are reloaded every second, so sizes and order progress live.
 */
export function useTree(scanId: number, rootId: number, running: boolean): UseTree {
  const [children, setChildren] = useState<ReadonlyMap<number, ChildrenResult>>(new Map())
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => new Set([rootId]))
  const expandedRef = useRef(expanded)
  useEffect(() => {
    expandedRef.current = expanded
  }, [expanded])

  const load = useCallback(
    async (ids: number[]) => {
      if (ids.length === 0) return
      const loaded = await Promise.all(
        ids.map(async (nodeId) => {
          try {
            return [nodeId, await window.api.getChildren({ scanId, nodeId, limit: CHILD_LIMIT })] as const
          } catch {
            return null
          }
        })
      )
      setChildren((prev) => {
        const next = new Map(prev)
        for (const item of loaded) if (item) next.set(item[0], item[1])
        return next
      })
    },
    [scanId]
  )

  // The component using this hook is keyed by scan id, so a new scan starts from a clean state.
  useEffect(() => {
    let cancelled = false
    window.api
      .getChildren({ scanId, nodeId: rootId, limit: CHILD_LIMIT })
      .then((result) => {
        if (!cancelled) setChildren((prev) => new Map(prev).set(rootId, result))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [scanId, rootId])

  // Live refresh of the expanded folders while scanning.
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => void load([...expandedRef.current]), POLL_MS)
    return () => clearInterval(timer)
  }, [running, load])

  const expand = useCallback(
    (nodeId: number) => {
      setExpanded((prev) => (prev.has(nodeId) ? prev : new Set(prev).add(nodeId)))
      void load([nodeId])
    },
    [load]
  )

  const expandPath = useCallback(
    (nodeIds: number[]) => {
      setExpanded((prev) => {
        if (nodeIds.every((id) => prev.has(id))) return prev
        return new Set([...prev, ...nodeIds])
      })
      void load(nodeIds)
    },
    [load]
  )

  const collapse = useCallback((nodeId: number) => {
    setExpanded((prev) => {
      if (!prev.has(nodeId)) return prev
      const next = new Set(prev)
      next.delete(nodeId)
      return next
    })
  }, [])

  const toggle = useCallback(
    (nodeId: number) => (expandedRef.current.has(nodeId) ? collapse(nodeId) : expand(nodeId)),
    [collapse, expand]
  )

  const refresh = useCallback(() => void load([...expandedRef.current]), [load])

  return { children, expanded, toggle, collapse, expand, expandPath, refresh }
}
