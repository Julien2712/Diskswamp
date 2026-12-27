import type { DirNode } from './tree-store'

/**
 * Directory tree in columnar form: typed arrays are transferred between threads without copying
 * (a list of 180k objects costs more to clone than the whole parse). Index 0 is the root and
 * directories are numbered breadth first, so the children of a directory are consecutive ids.
 */
export interface TreeColumns {
  dirCount: number
  childCount: Uint32Array
  /** Names of directories 1..dirCount-1, joined with NUL (never valid in an NTFS name). */
  dirNames: string
  fileCount: Uint32Array
  totalBytes: Float64Array
  smallBytes: Float64Array
  smallCount: Uint32Array
  /** Big files, flattened: owner directory id, size, mtime, and NUL-joined names. */
  bigOwner: Uint32Array
  bigSize: Float64Array
  bigMtime: Float64Array
  bigNames: string
}

/** Exports the live part of a tree (deleted folders left out), renumbered breadth first. */
export function toColumns(store: { nodes: readonly DirNode[]; rootId: number }): TreeColumns {
  const order: DirNode[] = [store.nodes[store.rootId] as DirNode]
  let bigCount = 0
  for (let head = 0; head < order.length; head++) {
    const node = order[head] as DirNode
    bigCount += node.bigFiles.length
    for (const id of node.childIds) {
      const child = store.nodes[id]
      if (child && !child.removed) order.push(child)
    }
  }
  const n = order.length
  const c: TreeColumns = {
    dirCount: n,
    childCount: new Uint32Array(n), dirNames: '', fileCount: new Uint32Array(n), totalBytes: new Float64Array(n),
    smallBytes: new Float64Array(n), smallCount: new Uint32Array(n),
    bigOwner: new Uint32Array(bigCount), bigSize: new Float64Array(bigCount), bigMtime: new Float64Array(bigCount), bigNames: ''
  }
  const names: string[] = []
  const bigNames: string[] = []
  for (let id = 0; id < n; id++) {
    const node = order[id] as DirNode
    if (id > 0) names.push(node.name)
    let own = node.smallBytes
    let children = 0
    for (const childId of node.childIds) if (!store.nodes[childId]?.removed) children += 1
    for (const file of node.bigFiles) {
      const i = bigNames.length
      c.bigOwner[i] = id
      c.bigSize[i] = file.size
      c.bigMtime[i] = file.mtimeMs
      bigNames.push(file.name)
      own += file.size
    }
    c.childCount[id] = children
    c.totalBytes[id] = own
    c.fileCount[id] = node.smallCount + node.bigFiles.length
    c.smallBytes[id] = node.smallBytes
    c.smallCount[id] = node.smallCount
  }
  c.dirNames = names.join('\0')
  c.bigNames = bigNames.join('\0')
  return c
}
