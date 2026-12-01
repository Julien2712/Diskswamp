import type { BigFile, DirResult } from '../types'
import {
  applyFixups, newRecordInfo, parseBootSector, parseMft0, parseRecord,
  REPARSE_FLAG, ROOT_RECORD, type BootInfo, type Run
} from './ntfs'

/** Positional reader over a raw volume (or an image file). Offsets/lengths are sector aligned. */
export interface VolumeReader {
  /** Fills `buffer` from `position`; returns the number of bytes read. */
  read(position: number, buffer: Buffer): number
}

export interface MftScanOptions {
  bigFileBytes: number
  sizeOnDisk: boolean
}

export interface MftProgress {
  recordsDone: number
  recordsTotal: number
  files: number
  bytes: number
}

export interface MftHooks {
  onProgress?: (progress: MftProgress) => void
  isCancelled?: () => boolean
}

/**
 * Directory tree in columnar form: typed arrays are transferred between threads without copying
 * (a list of 180k objects costs more to clone than the whole parse). Index 0 is the root and
 * directories are numbered breadth first, so the children of a directory are consecutive ids.
 */
export interface MftColumns {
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

export interface MftScanResult {
  columns: MftColumns
  files: number
  dirs: number
  bytes: number
  /** Records that looked like MFT records but failed validation. */
  corruptRecords: number
}

/** Expands columns into per-directory results, in id order, ready for `TreeStore.applyResult`. */
export function columnsToDirResults(c: MftColumns): DirResult[] {
  const dirNames = c.dirCount > 1 ? c.dirNames.split('\0') : []
  const bigNames = c.bigOwner.length > 0 ? c.bigNames.split('\0') : []
  const results: DirResult[] = new Array<DirResult>(c.dirCount)
  let nextChild = 0 // names index of the first child of the current directory
  let big = 0
  for (let id = 0; id < c.dirCount; id++) {
    const kids = c.childCount[id] as number
    const bigFiles: BigFile[] = []
    while (big < c.bigOwner.length && c.bigOwner[big] === id) {
      bigFiles.push({ name: bigNames[big] as string, size: c.bigSize[big] as number, mtimeMs: c.bigMtime[big] as number })
      big += 1
    }
    results[id] = {
      id,
      subdirs: dirNames.slice(nextChild, nextChild + kids),
      bigFiles,
      smallBytes: c.smallBytes[id] as number,
      smallCount: c.smallCount[id] as number,
      fileCount: c.fileCount[id] as number,
      totalBytes: c.totalBytes[id] as number,
      skippedFiles: 0
    }
    nextChild += kids
  }
  return results
}

export class MftError extends Error {
  constructor(
    readonly code: 'NOT_NTFS' | 'UNSUPPORTED' | 'READ_ERROR' | 'CANCELLED',
    message: string
  ) {
    super(message)
    this.name = 'MftError'
  }
}

const CHUNK_BYTES = 16 * 1024 * 1024
const NO_PARENT = 0xffffffff

function roundUp(value: number, multiple: number): number {
  return Math.ceil(value / multiple) * multiple
}

function readFully(reader: VolumeReader, position: number, target: Buffer): void {
  let done = 0
  while (done < target.length) {
    const n = reader.read(position + done, target.subarray(done))
    if (n <= 0) throw new MftError('READ_ERROR', `Unexpected end of volume at ${position + done}`)
    done += n
  }
}

/** Reads the whole MFT of an NTFS volume and returns the directory tree with aggregated sizes. */
export function scanMft(reader: VolumeReader, options: MftScanOptions, hooks: MftHooks = {}): MftScanResult {
  // --- Boot sector and $MFT location -------------------------------------------------------
  const probe = Buffer.alloc(4096)
  readFully(reader, 0, probe)
  const boot: BootInfo | null = parseBootSector(probe)
  if (!boot) throw new MftError('NOT_NTFS', 'Not an NTFS volume')
  const { bytesPerSector, bytesPerCluster, recordSize } = boot

  const rec0 = Buffer.alloc(roundUp(recordSize, bytesPerSector))
  readFully(reader, boot.mftOffset, rec0)
  if (!applyFixups(rec0, 0, recordSize)) throw new MftError('UNSUPPORTED', '$MFT record 0 is corrupt')
  const mft = parseMft0(rec0, 0, recordSize)
  if (!mft) throw new MftError('UNSUPPORTED', '$MFT data attribute not found')
  if (mft.fragmentedAttributeList) throw new MftError('UNSUPPORTED', '$MFT is described by an attribute list')

  const runs: Run[] = mft.runs
  const allocated = runs.reduce((sum, r) => sum + r.length * bytesPerCluster, 0)
  const recordCount = Math.floor(Math.min(mft.realSize, allocated) / recordSize)
  if (recordCount <= ROOT_RECORD) throw new MftError('UNSUPPORTED', 'MFT too small')

  /** Reads `buffer.length` bytes of the $MFT stream starting at virtual offset `virtualOffset`. */
  const readMftStream = (virtualOffset: number, buffer: Buffer): void => {
    let runStart = 0
    let cursor = virtualOffset
    let filled = 0
    for (const run of runs) {
      const runBytes = run.length * bytesPerCluster
      if (cursor >= runStart + runBytes) {
        runStart += runBytes
        continue
      }
      const within = cursor - runStart
      const take = Math.min(buffer.length - filled, runBytes - within)
      const target = buffer.subarray(filled, filled + take)
      if (run.lcn < 0) target.fill(0)
      else readFully(reader, run.lcn * bytesPerCluster + within, target)
      filled += take
      cursor += take
      runStart += runBytes
      if (filled === buffer.length) return
    }
    if (filled < buffer.length) buffer.subarray(filled).fill(0)
  }

  // --- Per-record state (typed arrays: ~40 bytes/record, no per-file objects) ----------------
  const n = recordCount
  const parent = new Uint32Array(n).fill(NO_PARENT)
  const kind = new Uint8Array(n) // 0 ignore, 1 file, 2 directory
  const fileCount = new Uint32Array(n)
  const totalBytes = new Float64Array(n)
  const smallBytes = new Float64Array(n)
  const smallCount = new Uint32Array(n)
  const bigFiles = new Map<number, BigFile[]>()
  const dirNames = new Map<number, string>()
  const info = newRecordInfo()

  let files = 0
  let bytes = 0
  let corrupt = 0

  const extSizes = new Map<number, [number, number]>()
  const deferred = new Map<number, { parent: number; name: string; mtimeMs: number; cachedSize: number }>()

  const addFile = (p: number, size: number, nameOf: () => string, mtimeMs: number): void => {
    if (p >= n) return
    fileCount[p] = (fileCount[p] as number) + 1
    totalBytes[p] = (totalBytes[p] as number) + size
    files += 1
    bytes += size
    if (size >= options.bigFileBytes) {
      const list = bigFiles.get(p)
      const big: BigFile = { name: nameOf(), size, mtimeMs }
      if (list) list.push(big)
      else bigFiles.set(p, [big])
    } else {
      smallBytes[p] = (smallBytes[p] as number) + size
      smallCount[p] = (smallCount[p] as number) + 1
    }
  }

  const recordsPerChunk = Math.max(1, Math.floor(CHUNK_BYTES / recordSize))
  const chunk = Buffer.alloc(roundUp(recordsPerChunk * recordSize, bytesPerSector))

  for (let first = 0; first < n; first += recordsPerChunk) {
    if (hooks.isCancelled?.()) throw new MftError('CANCELLED', 'Cancelled')
    const count = Math.min(recordsPerChunk, n - first)
    const wanted = Math.min(chunk.length, roundUp(count * recordSize, bytesPerSector))
    readMftStream(first * recordSize, chunk.subarray(0, wanted))

    for (let j = 0; j < count; j++) {
      const off = j * recordSize
      const number = first + j
      if (chunk.readUInt32LE(off) !== 0x454c4946) continue // unused / zeroed slot
      if (!applyFixups(chunk, off, recordSize)) {
        corrupt += 1
        continue
      }
      if (!parseRecord(chunk, off, recordSize, info)) continue
      if (info.inUse && !info.isBase) {
        // Extension record: remember the real size of a file whose $DATA moved out of its base record.
        if (info.hasData) extSizes.set(info.baseRecord, [info.dataRealSize, info.dataAllocSize])
        continue
      }
      if (!info.inUse || !info.hasName) continue

      if (info.isDir) {
        // Junctions and symlinks to directories are not real content: never descend into them.
        if ((info.nameFlags & REPARSE_FLAG) !== 0) continue
        kind[number] = 2
        parent[number] = info.parent
        dirNames.set(number, chunk.toString('utf16le', info.nameOffset, info.nameOffset + info.nameLength * 2))
        continue
      }

      kind[number] = 1
      parent[number] = info.parent
      if (!info.hasData && info.hasAttrList) {
        // $DATA lives in an extension record that may come later: settle the size after the pass.
        deferred.set(number, {
          parent: info.parent,
          name: chunk.toString('utf16le', info.nameOffset, info.nameOffset + info.nameLength * 2),
          mtimeMs: info.mtimeMs,
          cachedSize: info.nameRealSize
        })
        continue
      }
      addFile(info.parent, options.sizeOnDisk ? info.dataAllocSize : info.dataRealSize, () =>
        chunk.toString('utf16le', info.nameOffset, info.nameOffset + info.nameLength * 2), info.mtimeMs)
    }
    hooks.onProgress?.({ recordsDone: first + count, recordsTotal: n, files, bytes })
  }

  // Files whose data stream sits in an extension record: use its real size (the size cached in
  // $FILE_NAME is often stale or 0 for big fragmented files such as games, VM disks and hiberfil.sys).
  for (const [number, file] of deferred) {
    const ext = extSizes.get(number)
    const size = ext ? (options.sizeOnDisk ? ext[1] : ext[0]) : file.cachedSize
    addFile(file.parent, size, () => file.name, file.mtimeMs)
  }
  deferred.clear()

  // --- Directory tree, breadth first from the root (record 5) -------------------------------
  const childrenOf = new Map<number, number[]>()
  for (const [number] of dirNames) {
    const p = parent[number] as number
    if (number === ROOT_RECORD || p >= n || kind[p] !== 2) continue
    const list = childrenOf.get(p)
    if (list) list.push(number)
    else childrenOf.set(p, [number])
  }

  const queue: number[] = [ROOT_RECORD]
  for (let head = 0; head < queue.length; head++) {
    const kids = childrenOf.get(queue[head] as number)
    if (kids) for (const kid of kids) queue.push(kid)
  }

  const dirCount = queue.length
  const columns: MftColumns = {
    dirCount,
    childCount: new Uint32Array(dirCount),
    dirNames: '',
    fileCount: new Uint32Array(dirCount),
    totalBytes: new Float64Array(dirCount),
    smallBytes: new Float64Array(dirCount),
    smallCount: new Uint32Array(dirCount),
    bigOwner: new Uint32Array(0),
    bigSize: new Float64Array(0),
    bigMtime: new Float64Array(0),
    bigNames: ''
  }
  const names: string[] = []
  const owners: number[] = []
  const sizes: number[] = []
  const mtimes: number[] = []
  const bigNames: string[] = []
  let reachableFiles = 0
  let reachableBytes = 0
  for (let id = 0; id < dirCount; id++) {
    const record = queue[id] as number
    columns.childCount[id] = childrenOf.get(record)?.length ?? 0
    columns.fileCount[id] = fileCount[record] as number
    columns.totalBytes[id] = totalBytes[record] as number
    columns.smallBytes[id] = smallBytes[record] as number
    columns.smallCount[id] = smallCount[record] as number
    reachableFiles += columns.fileCount[id] as number
    reachableBytes += columns.totalBytes[id] as number
    if (id > 0) names.push(dirNames.get(record) ?? '')
    for (const f of bigFiles.get(record) ?? []) {
      owners.push(id)
      sizes.push(f.size)
      mtimes.push(f.mtimeMs)
      bigNames.push(f.name)
    }
  }
  columns.dirNames = names.join('\0')
  columns.bigOwner = Uint32Array.from(owners)
  columns.bigSize = Float64Array.from(sizes)
  columns.bigMtime = Float64Array.from(mtimes)
  columns.bigNames = bigNames.join('\0')

  // Counters describe what is reachable from the root, i.e. what the tree will show.
  return { columns, files: reachableFiles, dirs: dirCount, bytes: reachableBytes, corruptRecords: corrupt }
}
