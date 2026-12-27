import { createHash } from 'node:crypto'
import { mkdir, open, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ChangeEntry, CompareResult, SnapshotMeta } from '@shared/snapshots'
import type { TreeStore } from '../scanner/tree-store'

/** What is kept of a scan: the size of every folder above a threshold, keyed by path below the root. */
export interface Snapshot extends SnapshotMeta {
  version: 1
  /** `[relativePath, bytes]`, '/'-separated, '' for the root. */
  dirs: [string, number][]
}

export const SNAPSHOT_MIN_DIR_BYTES = 1024 * 1024
export const KEEP_PER_ROOT = 10

export function buildSnapshot(store: TreeStore, takenAt: number, minBytes = SNAPSHOT_MIN_DIR_BYTES): Snapshot {
  const root = store.nodes[store.rootId]
  const dirs: [string, number][] = []
  const walk = (id: number, rel: string): void => {
    const node = store.nodes[id]
    if (!node || node.removed) return
    if (node.size >= minBytes || id === store.rootId) dirs.push([rel, node.size])
    // A folder below the threshold cannot have bigger children.
    if (node.size < minBytes && id !== store.rootId) return
    for (const childId of node.childIds) {
      const child = store.nodes[childId]
      if (child) walk(childId, rel === '' ? child.name : `${rel}/${child.name}`)
    }
  }
  walk(store.rootId, '')
  return {
    version: 1,
    id: `${rootHash(store.rootPath)}-${takenAt}`,
    rootPath: store.rootPath,
    takenAt,
    totalBytes: root?.size ?? 0,
    files: root?.files ?? 0,
    dirs
  }
}

export function rootHash(rootPath: string): string {
  return createHash('sha1').update(rootPath.toLowerCase()).digest('hex').slice(0, 12)
}

function parentOf(rel: string): string | null {
  if (rel === '') return null
  const i = rel.lastIndexOf('/')
  return i < 0 ? '' : rel.slice(0, i)
}

/**
 * Folder-level differences between two snapshots of the same root. A folder is listed only when
 * its own change is not mostly explained by one of its sub-folders, so the result points at the
 * folders really responsible (not at every parent up to the root).
 */
export function compareSnapshots(previous: Snapshot, current: Snapshot, options = { minDelta: 1024 * 1024, explained: 0.8 }): CompareResult {
  const before = new Map(previous.dirs)
  const after = new Map(current.dirs)
  const keys = new Set([...before.keys(), ...after.keys()])
  const delta = new Map<string, number>()
  for (const key of keys) delta.set(key, (after.get(key) ?? 0) - (before.get(key) ?? 0))

  // Largest same-sign change among direct sub-folders.
  const biggestChild = new Map<string, number>()
  for (const [key, d] of delta) {
    const parent = parentOf(key)
    if (parent === null) continue
    const current = biggestChild.get(parent) ?? 0
    if (Math.sign(d) === Math.sign(delta.get(parent) ?? 0) && Math.abs(d) > Math.abs(current)) biggestChild.set(parent, d)
  }

  const changes: ChangeEntry[] = []
  const sep = current.rootPath.includes('\\') ? '\\' : '/'
  for (const [key, d] of delta) {
    if (key === '' || Math.abs(d) < options.minDelta) continue
    if (Math.abs(biggestChild.get(key) ?? 0) >= Math.abs(d) * options.explained) continue
    const b = before.get(key) ?? 0
    const a = after.get(key) ?? 0
    const base = current.rootPath.replace(/[\\/]+$/, '')
    changes.push({
      path: key === '' ? current.rootPath : `${base}${sep}${key.split('/').join(sep)}`,
      name: key.split('/').pop() ?? key,
      before: b,
      after: a,
      delta: d,
      status: b === 0 ? 'new' : a === 0 ? 'removed' : d > 0 ? 'grown' : 'shrunk'
    })
  }
  changes.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta))
  return {
    rootPath: current.rootPath,
    previous: meta(previous),
    currentTotal: current.totalBytes,
    totalDelta: current.totalBytes - previous.totalBytes,
    changes
  }
}

export function meta(snapshot: Snapshot): SnapshotMeta {
  return { id: snapshot.id, rootPath: snapshot.rootPath, takenAt: snapshot.takenAt, totalBytes: snapshot.totalBytes, files: snapshot.files }
}

const HEAD_BYTES = 8192

/** Reads only the fields written before the (possibly huge) folder list. */
async function readHead(path: string): Promise<Snapshot> {
  const handle = await open(path, 'r')
  let head: string
  try {
    const buffer = Buffer.alloc(HEAD_BYTES)
    const { bytesRead } = await handle.read(buffer, 0, HEAD_BYTES, 0)
    head = buffer.toString('utf8', 0, bytesRead)
  } finally {
    await handle.close()
  }
  const end = head.indexOf(',"dirs":[')
  if (end < 0) return JSON.parse(await readFile(path, 'utf8')) as Snapshot
  return { ...(JSON.parse(head.slice(0, end) + '}') as Snapshot), dirs: [] }
}

/** Snapshots stored as JSON files in one directory. */
export class SnapshotStore {
  constructor(private readonly dir: string) {}

  async save(snapshot: Snapshot): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    await writeFile(join(this.dir, `${snapshot.id}.json`), JSON.stringify(snapshot))
    await this.prune(snapshot.rootPath)
  }

  async list(rootPath: string): Promise<SnapshotMeta[]> {
    const prefix = rootHash(rootPath) + '-'
    let names: string[]
    try {
      names = await readdir(this.dir)
    } catch {
      return []
    }
    const metas: SnapshotMeta[] = []
    for (const name of names) {
      if (!name.startsWith(prefix) || !name.endsWith('.json')) continue
      try {
        const snap = await readHead(join(this.dir, name))
        if (snap.version === 1) metas.push(meta(snap))
      } catch {
        // corrupted file: ignore
      }
    }
    return metas.sort((a, b) => b.takenAt - a.takenAt)
  }

  async load(id: string): Promise<Snapshot | null> {
    if (!/^[a-f0-9]{12}-\d+$/.test(id)) return null // ids come from the renderer: never build arbitrary paths
    try {
      const snap = JSON.parse(await readFile(join(this.dir, `${id}.json`), 'utf8')) as Snapshot
      return snap.version === 1 ? snap : null
    } catch {
      return null
    }
  }

  async remove(id: string): Promise<void> {
    if (!/^[a-f0-9]{12}-\d+$/.test(id)) return
    await rm(join(this.dir, `${id}.json`), { force: true })
  }

  private async prune(rootPath: string): Promise<void> {
    const all = await this.list(rootPath)
    for (const old of all.slice(KEEP_PER_ROOT)) await this.remove(old.id)
  }
}
