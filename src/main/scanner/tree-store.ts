import { join } from 'node:path'
import type { TreeEntry } from '@shared/scan'
import type { BigFile, DirResult } from './types'

export interface DirNode {
  id: number
  /** -1 for the root. */
  parent: number
  /** Directory name (the full root path for the root node). */
  name: string
  /** Recursive size in bytes of what has been scanned so far. */
  size: number
  /** Recursive number of files. */
  files: number
  childIds: number[]
  bigFiles: BigFile[]
  smallBytes: number
  smallCount: number
  error: string | null
  scanned: boolean
}

export interface TopFile {
  nodeId: number
  name: string
  size: number
  mtimeMs: number
}

/** Keeps the N largest files seen, using a binary min-heap on size. */
class TopFiles {
  private readonly heap: TopFile[] = []
  constructor(private readonly capacity: number) {}

  offer(file: TopFile): void {
    if (this.capacity <= 0) return
    if (this.heap.length < this.capacity) {
      this.heap.push(file)
      this.siftUp(this.heap.length - 1)
    } else if (file.size > (this.heap[0]?.size ?? Infinity)) {
      this.heap[0] = file
      this.siftDown(0)
    }
  }

  /** Sorted by size, largest first. */
  toSortedArray(): TopFile[] {
    return [...this.heap].sort((a, b) => b.size - a.size)
  }

  remove(predicate: (file: TopFile) => boolean): void {
    const kept = this.heap.filter((f) => !predicate(f))
    this.heap.length = 0
    for (const f of kept) {
      this.heap.push(f)
      this.siftUp(this.heap.length - 1)
    }
  }

  private siftUp(start: number): void {
    let i = start
    while (i > 0) {
      const parent = (i - 1) >> 1
      const a = this.heap[i]
      const p = this.heap[parent]
      if (!a || !p || p.size <= a.size) break
      this.heap[i] = p
      this.heap[parent] = a
      i = parent
    }
  }

  private siftDown(start: number): void {
    let i = start
    for (;;) {
      const left = 2 * i + 1
      const right = left + 1
      let smallest = i
      if (left < this.heap.length && (this.heap[left]?.size ?? 0) < (this.heap[smallest]?.size ?? 0)) smallest = left
      if (right < this.heap.length && (this.heap[right]?.size ?? 0) < (this.heap[smallest]?.size ?? 0)) smallest = right
      if (smallest === i) break
      const a = this.heap[i]
      const b = this.heap[smallest]
      if (!a || !b) break
      this.heap[i] = b
      this.heap[smallest] = a
      i = smallest
    }
  }
}

/**
 * In-memory tree of a scan. Only folders are nodes; files above the "big file" threshold are kept
 * individually inside their folder, the rest is aggregated, so memory stays bounded for huge disks.
 */
export class TreeStore {
  readonly rootPath: string
  readonly rootId = 0
  readonly nodes: DirNode[] = []
  private readonly top: TopFiles

  constructor(rootPath: string, topFilesCapacity = 200) {
    this.rootPath = rootPath
    this.top = new TopFiles(topFilesCapacity)
    this.nodes.push({
      id: 0,
      parent: -1,
      name: rootPath,
      size: 0,
      files: 0,
      childIds: [],
      bigFiles: [],
      smallBytes: 0,
      smallCount: 0,
      error: null,
      scanned: false
    })
  }

  getNode(id: number): DirNode | undefined {
    return this.nodes[id]
  }

  getPath(id: number): string {
    const parts: string[] = []
    let current = this.nodes[id]
    while (current && current.parent >= 0) {
      parts.push(current.name)
      current = this.nodes[current.parent]
    }
    return parts.length === 0 ? this.rootPath : join(this.rootPath, ...parts.reverse())
  }

  /** Records the scan of one directory; returns the ids of the newly discovered subfolders. */
  applyResult(result: DirResult): number[] {
    const node = this.nodes[result.id]
    if (!node || node.scanned) return []
    node.scanned = true
    node.bigFiles = result.bigFiles
    node.smallBytes = result.smallBytes
    node.smallCount = result.smallCount
    node.error = result.error ?? null

    const created: number[] = []
    for (const name of result.subdirs) {
      const child: DirNode = {
        id: this.nodes.length,
        parent: node.id,
        name,
        size: 0,
        files: 0,
        childIds: [],
        bigFiles: [],
        smallBytes: 0,
        smallCount: 0,
        error: null,
        scanned: false
      }
      this.nodes.push(child)
      node.childIds.push(child.id)
      created.push(child.id)
    }

    this.propagate(node, result.totalBytes, result.fileCount)
    for (const file of result.bigFiles) {
      this.top.offer({ nodeId: node.id, name: file.name, size: file.size, mtimeMs: file.mtimeMs })
    }
    return created
  }

  private propagate(from: DirNode, bytes: number, files: number): void {
    let current: DirNode | undefined = from
    while (current) {
      current.size += bytes
      current.files += files
      current = current.parent >= 0 ? this.nodes[current.parent] : undefined
    }
  }

  /** Children of a folder sorted by size (largest first), capped by `limit`. */
  getChildren(id: number, limit = Infinity): { entries: TreeEntry[]; total: number; nodeSize: number } {
    const node = this.nodes[id]
    if (!node) return { entries: [], total: 0, nodeSize: 0 }

    type Item = { kind: 'dir'; size: number; child: DirNode } | { kind: 'file'; size: number; file: BigFile } | { kind: 'small'; size: number }
    const items: Item[] = []
    for (const childId of node.childIds) {
      const child = this.nodes[childId]
      if (child) items.push({ kind: 'dir', size: child.size, child })
    }
    for (const file of node.bigFiles) items.push({ kind: 'file', size: file.size, file })
    if (node.smallCount > 0) items.push({ kind: 'small', size: node.smallBytes })
    items.sort((a, b) => b.size - a.size)

    const dirPath = this.getPath(id)
    const entries = items.slice(0, limit).map((item): TreeEntry => {
      if (item.kind === 'dir') {
        const child = item.child
        return {
          kind: 'dir',
          nodeId: child.id,
          name: child.name,
          path: join(dirPath, child.name),
          size: child.size,
          items: child.files,
          mtimeMs: null,
          hasChildren: child.childIds.length > 0 || child.bigFiles.length > 0 || child.smallCount > 0
        }
      }
      if (item.kind === 'file') {
        return {
          kind: 'file',
          nodeId: null,
          name: item.file.name,
          path: join(dirPath, item.file.name),
          size: item.file.size,
          items: 1,
          mtimeMs: item.file.mtimeMs,
          hasChildren: false
        }
      }
      return {
        kind: 'small',
        nodeId: null,
        name: '',
        path: dirPath,
        size: node.smallBytes,
        items: node.smallCount,
        mtimeMs: null,
        hasChildren: false
      }
    })
    return { entries, total: items.length, nodeSize: node.size }
  }

  /** The largest individual files found (above the big-file threshold), with full paths. */
  getTopFiles(limit: number): (TopFile & { path: string })[] {
    return this.top
      .toSortedArray()
      .slice(0, limit)
      .map((f) => ({ ...f, path: join(this.getPath(f.nodeId), f.name) }))
  }

  /** Internal hook used by deletion to keep the top list in sync. */
  removeFromTop(predicate: (file: TopFile) => boolean): void {
    this.top.remove(predicate)
  }

  get totalDirs(): number {
    return this.nodes.length
  }
}
