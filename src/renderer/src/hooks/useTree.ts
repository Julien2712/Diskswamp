import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChildrenResult } from '@shared/scan'

const CHILD_LIMIT = 500
const POLL_MS = 1000

type Loaded = (readonly [number, ChildrenResult])[]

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

async function fetchMany(scanId: number, ids: number[]): Promise<Loaded> {
  const loaded = await Promise.all(
    ids.map(async (nodeId) => {
      try {
        return [nodeId, await window.api.getChildren({ scanId, nodeId, limit: CHILD_LIMIT })] as const
      } catch {
        return null
      }
    })
  )
  return loaded.filter((item): item is readonly [number, ChildrenResult] => item !== null)
}

/**
 * Lazily loads folder contents from the main process. While the scan is running the expanded
 * folders are reloaded every second, so sizes and order progress live. `revision` bumps (after a
 * deletion, say) trigger a reload too. Mount it with `key={scanId}`.
 */
export function useTree(scanId: number, rootId: number, running: boolean, revision: number): UseTree {
  const [children, setChildren] = useState<ReadonlyMap<number, ChildrenResult>>(new Map())
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => new Set([rootId]))
  const expandedRef = useRef(expanded)
  useEffect(() => {
    expandedRef.current = expanded
  }, [expanded])

  const merge = useCallback((loaded: Loaded): void => {
    setChildren((prev) => {
      const next = new Map(prev)
      for (const [id, result] of loaded) next.set(id, result)
      return next
    })
  }, [])

  const load = useCallback(
    (ids: number[]): void => {
      if (ids.length > 0) void fetchMany(scanId, ids).then(merge)
    },
    [scanId, merge]
  )

  // First load, and reload after external changes (revision), of everything currently open.
  useEffect(() => {
    let cancelled = false
    void fetchMany(scanId, [...new Set([rootId, ...expandedRef.current])]).then((loaded) => {
      if (!cancelled) merge(loaded)
    })
    return () => {
      cancelled = true
    }
  }, [scanId, rootId, revision, merge])

  // Live refresh of the expanded folders while scanning.
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => load([...expandedRef.current]), POLL_MS)
    return () => clearInterval(timer)
  }, [running, load])

  const expand = useCallback(
    (nodeId: number) => {
      setExpanded((prev) => (prev.has(nodeId) ? prev : new Set(prev).add(nodeId)))
      load([nodeId])
    },
    [load]
  )

  const expandPath = useCallback(
    (nodeIds: number[]) => {
      setExpanded((prev) => (nodeIds.every((id) => prev.has(id)) ? prev : new Set([...prev, ...nodeIds])))
      load(nodeIds)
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

  const refresh = useCallback(() => load([...expandedRef.current]), [load])

  return { children, expanded, toggle, collapse, expandPath, expand, refresh }
}
