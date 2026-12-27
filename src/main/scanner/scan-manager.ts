import { join } from 'node:path'
import type { FastUnavailableReason, ScanMode, ScanProgress, ScanSummary, SkippedEntry } from '@shared/scan'
import type { DirJob, Executor } from './executor'
import type { FastRun, FastScanner } from './mft/mft-runner'
import { TreeStore } from './tree-store'
import type { DirResult, ScanOptions } from './types'

export const DEFAULT_OPTIONS: ScanOptions = {
  bigFileBytes: 1024 * 1024,
  sizeOnDisk: false
}

const MAX_BATCH = 24
const SKIPPED_SAMPLE_LIMIT = 500
const PROGRESS_INTERVAL_MS = 100

export interface ScanManagerOptions {
  /** Called to create each executor (worker) of the pool. */
  createExecutor: () => Executor
  concurrency: number
  scanOptions?: Partial<ScanOptions>
  /** Optional faster scan tried first (NTFS MFT); the directory walk is the automatic fallback. */
  fast?: FastScanner
  /** Throttled to at most one call every ~100 ms, plus one at the end. */
  onProgress?: (progress: ScanProgress) => void
}

export interface ActiveScan {
  scanId: number
  store: TreeStore
  /** Resolves when the scan is finished, cancelled or failed. Never rejects. */
  done: Promise<ScanSummary>
  cancel: () => void
}

/** Scans a root with the fast path when possible, otherwise a parallel breadth-first directory walk. */
export class ScanManager {
  private nextScanId = 1

  constructor(private readonly opts: ScanManagerOptions) {}

  /** Wraps an already filled tree (reopened from disk) as a finished scan. */
  adopt(store: TreeStore, summary: ScanSummary): ActiveScan {
    const scanId = this.nextScanId++
    return { scanId, store, done: Promise.resolve({ ...summary, scanId }), cancel: () => undefined }
  }

  start(rootPath: string): ActiveScan {
    const scanId = this.nextScanId++
    const store = new TreeStore(rootPath)
    const options: ScanOptions = { ...DEFAULT_OPTIONS, ...this.opts.scanOptions }
    const startedAt = Date.now()
    const executors: Executor[] = []
    // Each executor handles a single batch at a time: busy ones are out of `idle`.
    const idle: Executor[] = []
    const queue: DirJob[] = [{ id: store.rootId, path: rootPath }]
    const skippedSample: SkippedEntry[] = []

    let cancelled = false
    let inFlight = 0
    let filesScanned = 0
    let dirsScanned = 0
    let bytesScanned = 0
    let skipped = 0
    let currentPath = rootPath
    let lastProgress = 0
    let mode: ScanMode = 'classic'
    let fastUnavailable: FastUnavailableReason | undefined
    let fastMessage: string | undefined
    let fastRun: FastRun | null = null
    let fatal: string | undefined
    let finish: () => void = () => undefined

    const emitProgress = (force = false): void => {
      const now = Date.now()
      if (!force && now - lastProgress < PROGRESS_INTERVAL_MS) return
      lastProgress = now
      this.opts.onProgress?.({
        scanId,
        filesScanned,
        dirsScanned,
        bytesScanned,
        skipped,
        queued: queue.length,
        currentPath,
        elapsedMs: now - startedAt
      })
    }

    const handleResults = (jobs: DirJob[], results: DirResult[]): void => {
      for (const result of results) {
        const job = jobs.find((j) => j.id === result.id)
        const dirPath = job?.path ?? store.getPath(result.id)
        const created = store.applyResult(result)
        dirsScanned += 1
        filesScanned += result.fileCount
        bytesScanned += result.totalBytes
        skipped += result.skippedFiles
        currentPath = dirPath
        if (result.error) {
          skipped += 1
          if (skippedSample.length < SKIPPED_SAMPLE_LIMIT) skippedSample.push({ path: dirPath, code: result.error })
        }
        for (const childId of created) {
          const child = store.getNode(childId)
          if (child) queue.push({ id: childId, path: join(dirPath, child.name) })
        }
      }
    }

    const runBatch = async (executor: Executor, jobs: DirJob[]): Promise<void> => {
      try {
        const results = await executor.run(jobs, options)
        if (!cancelled) handleResults(jobs, results)
      } catch (error) {
        if (!cancelled) {
          const code = error instanceof Error ? error.message : 'EWORKER'
          handleResults(
            jobs,
            jobs.map((j): DirResult => ({
              id: j.id, subdirs: [], bigFiles: [], smallBytes: 0, smallCount: 0,
              fileCount: 0, totalBytes: 0, skippedFiles: 0, error: code
            }))
          )
        }
      } finally {
        idle.push(executor)
        inFlight -= 1
        emitProgress()
        pump()
      }
    }

    function pump(): void {
      if (cancelled) return
      while (queue.length > 0 && idle.length > 0) {
        const executor = idle.pop()
        if (!executor) break
        const size = Math.min(MAX_BATCH, Math.max(1, Math.ceil(queue.length / executors.length)))
        const jobs = queue.splice(0, size)
        inFlight += 1
        void runBatch(executor, jobs)
      }
      if (queue.length === 0 && inFlight === 0) finish()
    }

    const done = new Promise<ScanSummary>((resolve) => {
      let finished = false
      finish = (): void => {
        if (finished) return
        finished = true
        emitProgress(true)
        void Promise.allSettled(executors.map((e) => e.dispose())).then(() => {
          const node = store.getNode(store.rootId)
          resolve({
            scanId,
            mode,
            rootPath,
            rootNodeId: store.rootId,
            status: fatal ? 'error' : cancelled ? 'cancelled' : 'done',
            totalBytes: node?.size ?? 0,
            files: node?.files ?? 0,
            dirs: dirsScanned,
            skipped,
            skippedSample,
            elapsedMs: Date.now() - startedAt,
            finishedAt: Date.now(),
            ...(fastUnavailable ? { fastUnavailable } : {}),
            ...(fastMessage ? { fastMessage } : {}),
            ...(fatal ? { errorMessage: fatal } : {})
          })
        })
      }
    })

    const startClassic = (): void => {
      try {
        const count = Math.max(1, this.opts.concurrency)
        for (let i = 0; i < count; i++) {
          const executor = this.opts.createExecutor()
          executors.push(executor)
          idle.push(executor)
        }
      } catch (error) {
        fatal = error instanceof Error ? error.message : String(error)
        queue.length = 0
      }
      pump()
    }

    const begin = async (): Promise<void> => {
      if (cancelled) return // cancelled before the deferred start: launch nothing
      const fast = this.opts.fast
      if (fast?.supports(rootPath)) {
        currentPath = '$MFT'
        fastRun = fast.run(rootPath, options, (p) => {
          filesScanned = p.files
          bytesScanned = p.bytes
          emitProgress()
        })
        const outcome = await fastRun.promise
        fastRun = null
        if (cancelled) return
        if (outcome.ok) {
          store.loadColumns(outcome.columns)
          mode = 'mft'
          dirsScanned = outcome.columns.dirCount
          filesScanned = outcome.files
          bytesScanned = outcome.bytes
          finish()
          return
        }
        fastUnavailable = outcome.reason
        fastMessage = outcome.message
        filesScanned = 0
        bytesScanned = 0
        currentPath = rootPath
      }
      startClassic()
    }

    // Deferred so callers can attach handlers before the first progress event.
    queueMicrotask(() => void begin())

    return {
      scanId,
      store,
      done,
      cancel: (): void => {
        if (cancelled) return
        cancelled = true
        queue.length = 0
        fastRun?.cancel()
        finish()
      }
    }
  }
}
