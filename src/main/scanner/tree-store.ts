import { join, relative, isAbsolute, sep } from 'node:path'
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
  /** True once the folder (or an ancestor) was deleted; the node stays in `nodes` so ids remain stable. */
  removed: boolean
}

export interface TopFile {
  nodeId: number
  name: string
  size: number
  mtimeMs: number
}

/** What a path of the scan points to. */
export type ResolvedItem =
  | { kind: 'root'; nodeId: number }
  | { kind: 'dir'; nodeId: number; parentId: number; size: number; files: number }
  | { kind: 'file'; parentId: number; name: string; size: number }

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
      scanned: false,
      removed: false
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
        scanned: false,
        removed: false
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

  /**
   * Finds the folder or big file a path refers to, walking the scanned tree.
   * Returns null for anything the scan did not report (including small, aggregated files):
   * deletion is only ever allowed on things the user was shown.
   */
  resolve(target: string, caseInsensitive = false): ResolvedItem | null {
    const rel = relative(this.rootPath, target)
    if (rel === '') return { kind: 'root', nodeId: this.rootId }
    if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) return null
    const same = (a: string, b: string): boolean => (caseInsensitive ? a.toLowerCase() === b.toLowerCase() : a === b)
    const parts = rel.split(sep).filter((p) => p.length > 0)
    let node = this.nodes[this.rootId]
    for (let i = 0; node && i < parts.length; i++) {
      const part = parts[i] as string
      const last = i === parts.length - 1
      const child = node.childIds.map((id) => this.nodes[id]).find((c) => c && same(c.name, part))
      if (child) {
        if (last) return { kind: 'dir', nodeId: child.id, parentId: node.id, size: child.size, files: child.files }
        node = child
        continue
      }
      if (last) {
        const file = node.bigFiles.find((f) => same(f.name, part))
        if (file) return { kind: 'file', parentId: node.id, name: file.name, size: file.size }
      }
      return null
    }
    return null
  }

  private isWithin(nodeId: number, ancestorId: number): boolean {
    let current = this.nodes[nodeId]
    while (current) {
      if (current.id === ancestorId) return true
      current = current.parent >= 0 ? this.nodes[current.parent] : undefined
    }
    return false
  }

  /** Removes a folder (and everything below it) from the tree and from every ancestor's totals. */
  removeDir(nodeId: number): { bytes: number; files: number } | null {
    const node = this.nodes[nodeId]
    if (!node || node.parent < 0) return null
    const parent = this.nodes[node.parent]
    if (!parent) return null
    const freed = { bytes: node.size, files: node.files }
    this.top.remove((f) => this.isWithin(f.nodeId, nodeId))
    parent.childIds = parent.childIds.filter((id) => id !== nodeId)
    const stack = [nodeId]
    while (stack.length > 0) {
      const current = this.nodes[stack.pop() as number]
      if (!current) continue
      current.removed = true
      stack.push(...current.childIds)
    }
    this.propagate(parent, -freed.bytes, -freed.files)
    return freed
  }

  /** Removes one big file of a folder and updates the totals up to the root. */
  removeBigFile(parentId: number, name: string): { bytes: number; files: number } | null {
    const node = this.nodes[parentId]
    if (!node) return null
    const index = node.bigFiles.findIndex((f) => f.name === name)
    if (index < 0) return null
    const [file] = node.bigFiles.splice(index, 1)
    if (!file) return null
    this.top.remove((f) => f.nodeId === parentId && f.name === name)
    this.propagate(node, -file.size, -1)
    return { bytes: file.size, files: 1 }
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
