import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { promisify } from 'node:util'
import { constants, gunzip, gzip } from 'node:zlib'
import type { ScanSummary } from '@shared/scan'
import { toColumns, type TreeColumns } from '../scanner/columns'
import { TreeStore } from '../scanner/tree-store'

const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)

const FORMAT = 1
const NUMERIC = [
  ['childCount', Uint32Array], ['fileCount', Uint32Array], ['totalBytes', Float64Array], ['smallBytes', Float64Array],
  ['smallCount', Uint32Array], ['bigOwner', Uint32Array], ['bigSize', Float64Array], ['bigMtime', Float64Array]
] as const

interface Header {
  format: number
  summary: ScanSummary
  dirCount: number
  /** Byte length of each section, in file order. */
  sections: number[]
}

/** File layout (gzipped): header length (u32), JSON header, then the raw columns one after the other. */
export async function encodeScan(store: TreeStore, summary: ScanSummary): Promise<Buffer> {
  const c = toColumns(store)
  const sections = NUMERIC.map(([key]) => Buffer.from(c[key].buffer, c[key].byteOffset, c[key].byteLength))
  sections.push(Buffer.from(c.dirNames, 'utf8'), Buffer.from(c.bigNames, 'utf8'))
  const root = store.nodes[store.rootId]
  const header: Header = {
    format: FORMAT,
    summary: { ...summary, totalBytes: root?.size ?? 0, files: root?.files ?? 0 },
    dirCount: c.dirCount,
    sections: sections.map((s) => s.length)
  }
  const json = Buffer.from(JSON.stringify(header), 'utf8')
  const size = Buffer.alloc(4)
  size.writeUInt32LE(json.length)
  // Fastest level: names still shrink about four times, and compression runs off the main thread.
  return gzipAsync(Buffer.concat([size, json, ...sections]), { level: constants.Z_BEST_SPEED })
}

/** Throws on anything unexpected: the caller treats a bad file as "no saved scan". */
export async function decodeScan(data: Buffer): Promise<{ store: TreeStore; summary: ScanSummary }> {
  const raw = await gunzipAsync(data)
  const jsonLength = raw.readUInt32LE(0)
  const header = JSON.parse(raw.toString('utf8', 4, 4 + jsonLength)) as Header
  if (header.format !== FORMAT || header.sections.length !== NUMERIC.length + 2) throw new Error('Unknown format')
  let offset = 4 + jsonLength
  const take = (index: number): Buffer => {
    const length = header.sections[index] as number
    if (offset + length > raw.length) throw new Error('Truncated file')
    const part = raw.subarray(offset, offset + length)
    offset += length
    return part
  }
  const columns: Partial<Record<string, unknown>> = { dirCount: header.dirCount }
  NUMERIC.forEach(([key, Type], i) => {
    const part = take(i)
    // Copied: typed arrays need an aligned start.
    const aligned = new Uint8Array(part.length)
    aligned.set(part)
    columns[key] = new Type(aligned.buffer)
  })
  columns['dirNames'] = take(NUMERIC.length).toString('utf8')
  columns['bigNames'] = take(NUMERIC.length + 1).toString('utf8')
  const store = new TreeStore(header.summary.rootPath)
  store.loadColumns(columns as unknown as TreeColumns)
  return { store, summary: header.summary }
}

/** The last finished scan, kept in one file so the app can reopen it at once. */
export class LastScanFile {
  private queue: Promise<void> = Promise.resolve()

  constructor(private readonly path: string) {}

  save(store: TreeStore, summary: ScanSummary): Promise<void> {
    // One write at a time; written aside then renamed, so a crash never leaves half a file.
    this.queue = this.queue.catch(() => undefined).then(async () => {
      const data = await encodeScan(store, summary)
      await mkdir(dirname(this.path), { recursive: true })
      await writeFile(`${this.path}.tmp`, data)
      await rename(`${this.path}.tmp`, this.path)
    })
    return this.queue
  }

  async load(): Promise<{ store: TreeStore; summary: ScanSummary } | null> {
    let data: Buffer
    try {
      data = await readFile(this.path)
    } catch {
      return null
    }
    try {
      return await decodeScan(data)
    } catch {
      await rm(this.path, { force: true }).catch(() => undefined)
      return null
    }
  }
}
