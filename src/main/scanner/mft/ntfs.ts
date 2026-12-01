/**
 * Minimal NTFS structures parser (boot sector, MFT records, run lists).
 * Pure functions over Buffers: no I/O, so they are unit-testable on any platform.
 */

export interface BootInfo {
  bytesPerSector: number
  bytesPerCluster: number
  /** Byte offset of the $MFT on the volume. */
  mftOffset: number
  /** Size in bytes of one MFT record (usually 1024). */
  recordSize: number
}

export interface Run {
  /** Logical cluster number, or -1 for a sparse run. */
  lcn: number
  /** Length in clusters. */
  length: number
}

export interface Mft0Info {
  runs: Run[]
  /** Real size in bytes of the $MFT data stream. */
  realSize: number
  /** True when $MFT's own $DATA is split across extension records (unsupported). */
  fragmentedAttributeList: boolean
}

/** Parsed view of one MFT record. The object is reused between calls to avoid allocations. */
export interface RecordInfo {
  inUse: boolean
  isDir: boolean
  /** False for extension records (they belong to another base record). */
  isBase: boolean
  /** For extension records: record number of the base record they belong to. */
  baseRecord: number
  hasAttrList: boolean
  hasData: boolean
  hasName: boolean
  /** Record number of the parent directory. */
  parent: number
  /** Byte offset (in the buffer) and length (UTF-16 units) of the chosen file name. */
  nameOffset: number
  nameLength: number
  nameNamespace: number
  /** FILE_NAME attribute flags (0x400 = reparse point). */
  nameFlags: number
  /** Real/allocated size cached in the FILE_NAME attribute (fallback). */
  nameRealSize: number
  dataRealSize: number
  dataAllocSize: number
  /** Last modification time, ms since the Unix epoch (0 if unknown). */
  mtimeMs: number
}

export function newRecordInfo(): RecordInfo {
  return {
    inUse: false, isDir: false, isBase: true, baseRecord: 0, hasAttrList: false, hasData: false, hasName: false,
    parent: 0, nameOffset: 0, nameLength: 0, nameNamespace: 0, nameFlags: 0, nameRealSize: 0,
    dataRealSize: 0, dataAllocSize: 0, mtimeMs: 0
  }
}

export const REPARSE_FLAG = 0x400
export const ROOT_RECORD = 5

const TYPE_STANDARD_INFO = 0x10
const TYPE_ATTRIBUTE_LIST = 0x20
const TYPE_FILE_NAME = 0x30
const TYPE_DATA = 0x80
const TYPE_END = 0xffffffff
const FILETIME_TO_UNIX_MS = 11644473600000
const TWO32 = 4294967296

function u64(buf: Buffer, pos: number): number {
  return buf.readUInt32LE(pos) + buf.readUInt32LE(pos + 4) * TWO32
}

export function parseBootSector(buf: Buffer): BootInfo | null {
  if (buf.length < 512) return null
  if (buf.toString('latin1', 3, 11) !== 'NTFS    ') return null
  const bytesPerSector = buf.readUInt16LE(0x0b)
  const sectorsPerCluster = buf.readUInt8(0x0d)
  if (bytesPerSector < 512 || (bytesPerSector & (bytesPerSector - 1)) !== 0 || sectorsPerCluster === 0) return null
  const bytesPerCluster =
    sectorsPerCluster <= 0x80 ? bytesPerSector * sectorsPerCluster : bytesPerSector * 2 ** (256 - sectorsPerCluster)
  const mftLcn = u64(buf, 0x30)
  const recordCode = buf.readInt8(0x40)
  const recordSize = recordCode > 0 ? recordCode * bytesPerCluster : 2 ** -recordCode
  if (recordSize < 256 || recordSize > 65536 || mftLcn <= 0) return null
  return { bytesPerSector, bytesPerCluster, mftOffset: mftLcn * bytesPerCluster, recordSize }
}

/**
 * Undoes the update-sequence protection: the last 2 bytes of every 512-byte stripe were replaced
 * by a sequence number on disk. Returns false when the record is torn/corrupt.
 */
export function applyFixups(buf: Buffer, off: number, recordSize: number): boolean {
  const usaOffset = buf.readUInt16LE(off + 4)
  const usaCount = buf.readUInt16LE(off + 6)
  if (usaCount < 2 || usaOffset + usaCount * 2 > recordSize || (usaCount - 1) * 512 > recordSize) return false
  const usn0 = buf[off + usaOffset]
  const usn1 = buf[off + usaOffset + 1]
  for (let i = 1; i < usaCount; i++) {
    const end = off + i * 512 - 2
    if (buf[end] !== usn0 || buf[end + 1] !== usn1) return false
    buf[end] = buf[off + usaOffset + i * 2] as number
    buf[end + 1] = buf[off + usaOffset + i * 2 + 1] as number
  }
  return true
}

export function parseRunList(buf: Buffer, start: number, end: number): Run[] {
  const runs: Run[] = []
  let pos = start
  let lcn = 0
  while (pos < end) {
    const header = buf[pos] as number
    if (header === 0) break
    const lengthSize = header & 0x0f
    const offsetSize = header >> 4
    pos += 1
    if (pos + lengthSize + offsetSize > end) break
    let length = 0
    for (let i = 0; i < lengthSize; i++) length += (buf[pos + i] as number) * 2 ** (8 * i)
    pos += lengthSize
    if (offsetSize === 0) {
      runs.push({ lcn: -1, length })
    } else {
      let delta = 0
      for (let i = 0; i < offsetSize; i++) delta += (buf[pos + i] as number) * 2 ** (8 * i)
      if (((buf[pos + offsetSize - 1] as number) & 0x80) !== 0) delta -= 2 ** (8 * offsetSize)
      pos += offsetSize
      lcn += delta
      runs.push({ lcn, length })
    }
  }
  return runs
}

/** Extracts the run list and size of the $MFT from record 0 (fixups already applied). */
export function parseMft0(buf: Buffer, off: number, recordSize: number): Mft0Info | null {
  if (buf.toString('latin1', off, off + 4) !== 'FILE') return null
  let pos = off + buf.readUInt16LE(off + 0x14)
  const end = off + recordSize
  let info: Mft0Info | null = null
  let attrList = false
  while (pos + 8 <= end) {
    const type = buf.readUInt32LE(pos)
    if (type === TYPE_END) break
    const length = buf.readUInt32LE(pos + 4)
    if (length === 0 || pos + length > end) break
    if (type === TYPE_ATTRIBUTE_LIST) attrList = true
    if (type === TYPE_DATA && buf[pos + 9] === 0 && buf[pos + 8] === 1) {
      const runsStart = pos + buf.readUInt16LE(pos + 0x20)
      info = {
        runs: parseRunList(buf, runsStart, pos + length),
        realSize: u64(buf, pos + 0x30),
        fragmentedAttributeList: false
      }
    }
    pos += length
  }
  if (info) info.fragmentedAttributeList = attrList
  return info
}

/**
 * Parses one MFT record in place (fixups must already be applied).
 * Returns false when the record is not a valid FILE record.
 */
export function parseRecord(buf: Buffer, off: number, recordSize: number, out: RecordInfo): boolean {
  if (buf.readUInt32LE(off) !== 0x454c4946 /* 'FILE' */) return false
  const flags = buf.readUInt16LE(off + 0x16)
  out.inUse = (flags & 1) !== 0
  out.isDir = (flags & 2) !== 0
  const baseRef = buf.readUInt32LE(off + 0x20)
  out.isBase = baseRef === 0 && buf.readUInt16LE(off + 0x24) === 0
  out.baseRecord = out.isBase ? 0 : baseRef
  out.hasAttrList = false
  out.hasData = false
  out.hasName = false
  out.parent = 0
  out.nameOffset = 0
  out.nameLength = 0
  out.nameNamespace = 0
  out.nameFlags = 0
  out.nameRealSize = 0
  out.dataRealSize = 0
  out.dataAllocSize = 0
  out.mtimeMs = 0
  if (!out.inUse) return true

  const used = Math.min(buf.readUInt32LE(off + 0x18), recordSize)
  const end = off + used
  let pos = off + buf.readUInt16LE(off + 0x14)
  while (pos + 8 <= end) {
    const type = buf.readUInt32LE(pos)
    if (type === TYPE_END) break
    const length = buf.readUInt32LE(pos + 4)
    if (length < 16 || pos + length > end) break
    const nonResident = buf[pos + 8] === 1
    // Extension records only matter for their unnamed $DATA (a file whose data moved out of the base record).
    if (!out.isBase && type !== TYPE_DATA) {
      pos += length
      continue
    }
    if (type === TYPE_STANDARD_INFO && !nonResident) {
      const c = pos + buf.readUInt16LE(pos + 0x14)
      const filetime = u64(buf, c + 8)
      out.mtimeMs = filetime / 10000 - FILETIME_TO_UNIX_MS
    } else if (type === TYPE_FILE_NAME && !nonResident) {
      const c = pos + buf.readUInt16LE(pos + 0x14)
      const ns = buf[c + 0x41] as number
      // Prefer Win32/POSIX names over the 8.3 DOS alias; first name wins among equals.
      if (!out.hasName || (out.nameNamespace === 2 && ns !== 2)) {
        out.hasName = true
        out.parent = buf.readUInt32LE(c) // record numbers fit in 32 bits for any real volume
        out.nameRealSize = u64(buf, c + 0x30)
        out.nameFlags = buf.readUInt32LE(c + 0x38)
        out.nameLength = buf[c + 0x40] as number
        out.nameNamespace = ns
        out.nameOffset = c + 0x42
      }
    } else if (type === TYPE_ATTRIBUTE_LIST) {
      out.hasAttrList = true
    } else if (type === TYPE_DATA && buf[pos + 9] === 0) {
      // Unnamed data stream only (alternate data streams are ignored).
      if (!nonResident) {
        out.hasData = true
        out.dataRealSize = buf.readUInt32LE(pos + 0x10)
        out.dataAllocSize = out.dataRealSize
      } else if (u64(buf, pos + 0x10) === 0) {
        out.hasData = true
        out.dataAllocSize = u64(buf, pos + 0x28)
        out.dataRealSize = u64(buf, pos + 0x30)
      }
    }
    pos += length
  }
  return true
}
