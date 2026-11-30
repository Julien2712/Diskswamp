import type { VolumeReader } from '../../src/main/scanner/mft/mft-scan'

export const RECORD_SIZE = 1024
export const CLUSTER = 4096
const FILETIME_EPOCH_MS = 11644473600000

export interface SyntheticName {
  parent: number
  name: string
  /** 0 POSIX, 1 Win32, 2 DOS, 3 Win32+DOS */
  namespace?: number
  reparse?: boolean
  cachedSize?: number
}

export interface SyntheticRecord {
  inUse?: boolean
  dir?: boolean
  /** Base record number for extension records (0 = base record). */
  base?: number
  names?: SyntheticName[]
  /** Unnamed $DATA size; undefined = no $DATA attribute. */
  size?: number
  /** Allocated size for non-resident data (defaults to size rounded to clusters). */
  alloc?: number
  /** Force a resident $DATA (content is not written, only its length). */
  resident?: boolean
  attrList?: boolean
  mtimeMs?: number
  /** Break the update sequence so the record is rejected. */
  corrupt?: boolean
}

function align8(n: number): number {
  return (n + 7) & ~7
}

function u64(buf: Buffer, pos: number, value: number): void {
  buf.writeUInt32LE(value % 4294967296, pos)
  buf.writeUInt32LE(Math.floor(value / 4294967296), pos + 4)
}

export function buildRecord(spec: SyntheticRecord): Buffer {
  const rec = Buffer.alloc(RECORD_SIZE)
  rec.write('FILE', 0, 'latin1')
  const sectors = RECORD_SIZE / 512
  rec.writeUInt16LE(0x30, 4) // update sequence array offset
  rec.writeUInt16LE(sectors + 1, 6)
  rec.writeUInt16LE(0x38, 0x14) // first attribute
  rec.writeUInt16LE((spec.inUse === false ? 0 : 1) | (spec.dir ? 2 : 0), 0x16)
  rec.writeUInt32LE(RECORD_SIZE, 0x1c)
  if (spec.base) u64(rec, 0x20, spec.base)

  let pos = 0x38
  // $STANDARD_INFORMATION
  rec.writeUInt32LE(0x10, pos)
  rec.writeUInt32LE(0x48, pos + 4)
  rec.writeUInt16LE(0x18, pos + 0x0a)
  rec.writeUInt32LE(0x30, pos + 0x10)
  rec.writeUInt16LE(0x18, pos + 0x14)
  u64(rec, pos + 0x18 + 8, ((spec.mtimeMs ?? 0) + FILETIME_EPOCH_MS) * 10000)
  pos += 0x48

  // $FILE_NAME (one per name)
  for (const n of spec.names ?? []) {
    const nameBytes = Buffer.from(n.name, 'utf16le')
    const content = 0x42 + nameBytes.length
    const len = align8(0x18 + content)
    rec.writeUInt32LE(0x30, pos)
    rec.writeUInt32LE(len, pos + 4)
    rec.writeUInt16LE(0x18, pos + 0x0a)
    rec.writeUInt32LE(content, pos + 0x10)
    rec.writeUInt16LE(0x18, pos + 0x14)
    const c = pos + 0x18
    u64(rec, c, n.parent)
    u64(rec, c + 0x28, n.cachedSize ?? 0)
    u64(rec, c + 0x30, n.cachedSize ?? 0)
    rec.writeUInt32LE(n.reparse ? 0x400 : 0, c + 0x38)
    rec[c + 0x40] = n.name.length
    rec[c + 0x41] = n.namespace ?? 1
    nameBytes.copy(rec, c + 0x42)
    pos += len
  }

  if (spec.attrList) {
    rec.writeUInt32LE(0x20, pos)
    rec.writeUInt32LE(0x28, pos + 4)
    rec.writeUInt16LE(0x18, pos + 0x0a)
    rec.writeUInt32LE(0x10, pos + 0x10)
    rec.writeUInt16LE(0x18, pos + 0x14)
    pos += 0x28
  }

  if (spec.size !== undefined) {
    if (spec.resident) {
      rec.writeUInt32LE(0x80, pos)
      rec.writeUInt32LE(align8(0x18 + spec.size), pos + 4)
      rec.writeUInt16LE(0x18, pos + 0x0a)
      rec.writeUInt32LE(spec.size, pos + 0x10)
      rec.writeUInt16LE(0x18, pos + 0x14)
      pos += align8(0x18 + spec.size)
    } else {
      rec.writeUInt32LE(0x80, pos)
      rec.writeUInt32LE(0x48, pos + 4)
      rec[pos + 8] = 1
      rec.writeUInt16LE(0x40, pos + 0x0a)
      rec.writeUInt16LE(0x40, pos + 0x20)
      u64(rec, pos + 0x28, spec.alloc ?? Math.ceil(spec.size / CLUSTER) * CLUSTER)
      u64(rec, pos + 0x30, spec.size)
      u64(rec, pos + 0x38, spec.size)
      pos += 0x48
    }
  }
  rec.writeUInt32LE(0xffffffff, pos)
  rec.writeUInt32LE(pos + 8, 0x18)
  applyUpdateSequence(rec, spec.corrupt === true)
  return rec
}

/** Mimics what NTFS does on disk: stash each sector's last 2 bytes in the USA, write the USN there. */
function applyUpdateSequence(rec: Buffer, corrupt: boolean): void {
  const usn = 0x1234
  rec.writeUInt16LE(usn, 0x30)
  for (let i = 1; i <= RECORD_SIZE / 512; i++) {
    const end = i * 512 - 2
    rec[0x30 + i * 2] = rec[end] as number
    rec[0x30 + i * 2 + 1] = rec[end + 1] as number
    rec.writeUInt16LE(corrupt && i === 2 ? usn + 1 : usn, end)
  }
}

export function encodeRuns(runs: { lcn: number; length: number }[]): Buffer {
  const parts: number[] = []
  let prev = 0
  for (const run of runs) {
    const lenBytes: number[] = []
    for (let v = run.length; v > 0 || lenBytes.length === 0; v = Math.floor(v / 256)) lenBytes.push(v % 256)
    if (run.lcn < 0) {
      parts.push(lenBytes.length, ...lenBytes)
      continue
    }
    const delta = run.lcn - prev
    prev = run.lcn
    const offBytes: number[] = []
    let v = delta
    for (let i = 0; i < 8; i++) {
      offBytes.push(((v % 256) + 256) % 256)
      v = Math.floor(v / 256)
      const signBit = (offBytes[offBytes.length - 1] as number) & 0x80
      if ((delta >= 0 && v === 0 && !signBit) || (delta < 0 && v === -1 && signBit)) break
    }
    parts.push((offBytes.length << 4) | lenBytes.length, ...lenBytes, ...offBytes)
  }
  parts.push(0)
  return Buffer.from(parts)
}

export interface SyntheticVolume {
  reader: VolumeReader
  /** Read-call log, to assert alignment. */
  reads: { position: number; length: number }[]
}

/**
 * Builds an in-memory NTFS volume whose $MFT holds `records` (indexed by record number).
 * `mftRuns` positions the MFT on disk (default: one contiguous run at cluster 16).
 */
export function buildVolume(
  records: (SyntheticRecord | null)[],
  opts: { mftRuns?: { lcn: number; length: number }[]; corruptRecord0?: boolean } = {}
): SyntheticVolume {
  const mftBytes = records.length * RECORD_SIZE
  const mftClusters = Math.ceil(mftBytes / CLUSTER)
  const runs = opts.mftRuns ?? [{ lcn: 16, length: mftClusters }]

  const raw = buildRecord0(mftBytes, runs, opts.corruptRecord0 === true)

  const mftRecords: Buffer[] = records.map((r, i) => (i === 0 ? raw : r ? buildRecord(r) : Buffer.alloc(RECORD_SIZE)))

  const boot = buildBoot(runs[0]?.lcn ?? 16)

  const reads: { position: number; length: number }[] = []
  const reader: VolumeReader = {
    read(position, buffer) {
      reads.push({ position, length: buffer.length })
      buffer.fill(0)
      if (position < 4096) {
        boot.copy(buffer, 0, position, Math.min(4096, position + buffer.length))
        return buffer.length
      }
      // Map the byte range onto MFT runs.
      let virtual = 0
      for (const run of runs) {
        const runStart = run.lcn * CLUSTER
        const runBytes = run.length * CLUSTER
        if (run.lcn >= 0 && position < runStart + runBytes && position + buffer.length > runStart) {
          const from = Math.max(position, runStart)
          const to = Math.min(position + buffer.length, runStart + runBytes)
          for (let p = from; p < to; ) {
            const v = virtual + (p - runStart)
            const idx = Math.floor(v / RECORD_SIZE)
            const within = v % RECORD_SIZE
            const rec = mftRecords[idx]
            const n = Math.min(RECORD_SIZE - within, to - p)
            if (rec) rec.copy(buffer, p - position, within, within + n)
            p += n
          }
        }
        virtual += runBytes
      }
      return buffer.length
    }
  }
  return { reader, reads }
}


/** Record 0 ($MFT) describing an MFT of `mftBytes` stored in `runs`. */
export function buildRecord0(mftBytes: number, runs: { lcn: number; length: number }[], corrupt = false): Buffer {
  const mftClusters = Math.ceil(mftBytes / CLUSTER)
  const rec0 = buildRecord({ names: [{ parent: 0, name: '$MFT' }], size: mftBytes }) // kept out of the tree
  const runList = encodeRuns(runs)
  const dataPos = rec0.indexOf(Buffer.from([0x80, 0, 0, 0]), 0x38 + 0x48)
  const raw = unApplyUpdateSequence(rec0)
  raw.writeUInt32LE(align8(0x40 + runList.length), dataPos + 4)
  runList.copy(raw, dataPos + 0x40)
  raw.writeUInt32LE(0xffffffff, dataPos + align8(0x40 + runList.length))
  u64(raw, dataPos + 0x28, mftClusters * CLUSTER)
  u64(raw, dataPos + 0x30, mftBytes)
  raw.writeUInt32LE(dataPos + align8(0x40 + runList.length) + 8, 0x18)
  applyUpdateSequence(raw, corrupt)
  return raw
}

export function buildBoot(mftLcn: number): Buffer {
  const boot = Buffer.alloc(4096)
  boot.write('NTFS    ', 3, 'latin1')
  boot.writeUInt16LE(512, 0x0b)
  boot[0x0d] = CLUSTER / 512
  u64(boot, 0x30, mftLcn)
  boot.writeInt8(-10, 0x40) // 2^10 = 1024-byte records
  return boot
}

function unApplyUpdateSequence(rec: Buffer): Buffer {
  const out = Buffer.from(rec)
  for (let i = 1; i <= RECORD_SIZE / 512; i++) {
    out[i * 512 - 2] = out[0x30 + i * 2] as number
    out[i * 512 - 1] = out[0x30 + i * 2 + 1] as number
  }
  return out
}

export function file(parent: number, name: string, size: number, extra: Partial<SyntheticRecord> = {}): SyntheticRecord {
  return { names: [{ parent, name }], size, ...extra }
}

export function dir(parent: number, name: string, extra: Partial<SyntheticRecord> = {}): SyntheticRecord {
  return { dir: true, names: [{ parent, name }], ...extra }
}
