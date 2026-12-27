import { createHash } from 'node:crypto'
import { open, stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import type { DuplicateGroup, DuplicatesPhase } from '@shared/duplicates'
import { SYSTEM_FILE_NAMES, walkUserFolders } from '../insights/insights'
import type { TreeStore } from '../scanner/tree-store'

export interface Candidate {
  path: string
  size: number
  mtimeMs: number
}

export interface FindOptions {
  /** Ignore files smaller than this (the scan only keeps files above its own threshold anyway). */
  minBytes: number
  /** Bytes read at the start and at the end of a file for the cheap first comparison. */
  sampleBytes: number
  isCancelled?: () => boolean
  onProgress?: (phase: DuplicatesPhase, done: number, total: number, bytesHashed: number) => void
}

export const DEFAULT_FIND_OPTIONS: FindOptions = { minBytes: 1024 * 1024, sampleBytes: 64 * 1024 }

export interface FindResult {
  groups: DuplicateGroup[]
  wastedBytes: number
  candidates: number
  unreadable: number
  cancelled: boolean
}

/** Every big file of the scan that lives in user content (not in system or program folders). */
export function collectCandidates(store: TreeStore, minBytes: number): Candidate[] {
  const out: Candidate[] = []
  walkUserFolders(store, (node) => {
    if (node.bigFiles.length === 0) return
    const dir = store.getPath(node.id)
    const sep = dir.includes('\\') ? '\\' : '/'
    for (const file of node.bigFiles) {
      if (file.size < minBytes) continue
      const path = dir.endsWith(sep) ? dir + file.name : dir + sep + file.name
      if (SYSTEM_FILE_NAMES.has(file.name.toLowerCase())) continue
      out.push({ path, size: file.size, mtimeMs: file.mtimeMs })
    }
  })
  return out
}

class Cancelled extends Error {}

async function sampleHash(path: string, size: number, sampleBytes: number): Promise<string> {
  const handle = await open(path, 'r')
  try {
    const hash = createHash('sha256')
    const head = Buffer.alloc(Math.min(sampleBytes, size))
    const { bytesRead } = await handle.read(head, 0, head.length, 0)
    hash.update(head.subarray(0, bytesRead))
    if (size > sampleBytes * 2) {
      const middle = Buffer.alloc(sampleBytes)
      const m = await handle.read(middle, 0, sampleBytes, Math.floor(size / 2 - sampleBytes / 2))
      hash.update(middle.subarray(0, m.bytesRead))
    }
    if (size > sampleBytes) {
      const tail = Buffer.alloc(Math.min(sampleBytes, size))
      const t = await handle.read(tail, 0, tail.length, Math.max(0, size - tail.length))
      hash.update(tail.subarray(0, t.bytesRead))
    }
    return hash.digest('hex')
  } finally {
    await handle.close()
  }
}

function fullHash(path: string, isCancelled: () => boolean, onBytes: (n: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path, { highWaterMark: 1024 * 1024 })
    stream.on('data', (chunk) => {
      if (isCancelled()) {
        stream.destroy()
        reject(new Cancelled())
        return
      }
      hash.update(chunk)
      onBytes(chunk.length)
    })
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

/** Groups items by key and keeps only keys shared by several items. */
function keepShared<T>(items: T[], key: (item: T) => string): T[][] {
  const map = new Map<string, T[]>()
  for (const item of items) {
    const k = key(item)
    const list = map.get(k)
    if (list) list.push(item)
    else map.set(k, [item])
  }
  return [...map.values()].filter((list) => list.length > 1)
}

/** Small reads are cheap to overlap; whole files two at a time, so a spinning disk is not thrashed. */
const SAMPLE_CONCURRENCY = 8
const FULL_CONCURRENCY = 2

/** Runs `work` over the items with a few running at once. Stops at the first error. */
async function eachParallel<T>(items: T[], concurrency: number, work: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0
  let failed = false
  const lane = async (): Promise<void> => {
    while (!failed && next < items.length) {
      const index = next++
      try {
        await work(items[index] as T, index)
      } catch (error) {
        failed = true
        throw error
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, lane))
}

/**
 * Finds files with identical content: same size → same sampled bytes → same full SHA-256.
 * Only a few files are read at once, and each is re-checked against its scanned size,
 * so a file changed since the scan is skipped rather than reported wrongly.
 */
export async function findDuplicates(candidates: Candidate[], options: FindOptions = DEFAULT_FIND_OPTIONS): Promise<FindResult> {
  const isCancelled = options.isCancelled ?? ((): boolean => false)
  let unreadable = 0
  let bytesHashed = 0
  const progress = (phase: DuplicatesPhase, done: number, total: number): void => options.onProgress?.(phase, done, total, bytesHashed)

  const sizeGroups = keepShared(candidates.filter((c) => c.size >= options.minBytes), (c) => String(c.size))
  const shared = sizeGroups.flat()
  progress('sizes', shared.length, shared.length)

  // Hard links share their data: removing one copy frees nothing, so count each inode once.
  const seen = new Set<string>()
  const unique: Candidate[] = []
  const ids = new Array<{ id: string; known: boolean } | null>(shared.length).fill(null)
  await eachParallel(shared, SAMPLE_CONCURRENCY, async (c, i) => {
    if (isCancelled()) return
    try {
      const s = await stat(c.path, { bigint: true })
      if (Number(s.size) === c.size) ids[i] = { id: `${s.dev}:${s.ino}`, known: s.ino !== 0n }
      else unreadable += 1
    } catch {
      unreadable += 1
    }
  })
  shared.forEach((c, i) => {
    const link = ids[i]
    if (!link || (link.known && seen.has(link.id))) return
    seen.add(link.id)
    unique.push(c)
  })

  let result: DuplicateGroup[]
  try {
    if (isCancelled()) throw new Cancelled()
    // Phase 1: cheap sampled hash.
    const bySize = keepShared(unique, (c) => String(c.size))
    const toSample = bySize.flat()
    const sampled: (Candidate & { sample: string })[] = []
    let done = 0
    await eachParallel(toSample, SAMPLE_CONCURRENCY, async (c) => {
      if (isCancelled()) throw new Cancelled()
      try {
        sampled.push({ ...c, sample: await sampleHash(c.path, c.size, options.sampleBytes) })
        bytesHashed += Math.min(c.size, options.sampleBytes * 3)
      } catch {
        unreadable += 1
      }
      done += 1
      if (done % 20 === 0) progress('partial', done, toSample.length)
    })
    progress('partial', toSample.length, toSample.length)

    // Phase 2: full hash of what still looks identical.
    const maybe = keepShared(sampled, (c) => `${c.size}:${c.sample}`).flat()
    let fullDone = 0
    const hashed: (Candidate & { hash: string })[] = []
    await eachParallel(maybe, FULL_CONCURRENCY, async (c) => {
      if (isCancelled()) throw new Cancelled()
      try {
        const hash = await fullHash(c.path, isCancelled, (n) => {
          bytesHashed += n
        })
        hashed.push({ ...c, hash })
      } catch (error) {
        if (error instanceof Cancelled) throw error
        unreadable += 1
      }
      fullDone += 1
      progress('full', fullDone, maybe.length)
    })

    // Parallel reads finish in any order: sort so results never change between two runs.
    hashed.sort((a, b) => (a.path < b.path ? -1 : 1))
    result = keepShared(hashed, (c) => `${c.size}:${c.hash}`).map((list) => ({
      id: (list[0] as { hash: string }).hash,
      size: (list[0] as Candidate).size,
      files: list.map((c) => ({ path: c.path, mtimeMs: c.mtimeMs }))
    }))
  } catch (error) {
    if (!(error instanceof Cancelled)) throw error
    return { groups: [], wastedBytes: 0, candidates: shared.length, unreadable, cancelled: true }
  }

  result.sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1))
  return {
    groups: result,
    wastedBytes: result.reduce((n, g) => n + g.size * (g.files.length - 1), 0),
    candidates: shared.length,
    unreadable,
    cancelled: false
  }
}
