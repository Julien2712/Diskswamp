import { Worker } from 'node:worker_threads'
import { scanDir } from './scan-core'
import type { DirResult, ScanOptions, WorkerRequest, WorkerResponse } from './types'

export interface DirJob {
  id: number
  path: string
}

/** Something able to scan a batch of directories. One batch at a time per executor. */
export interface Executor {
  run(dirs: DirJob[], options: ScanOptions): Promise<DirResult[]>
  dispose(): Promise<void>
}

/** Scans in the calling thread. Used by unit tests and as a fallback. */
export class InlineExecutor implements Executor {
  async run(dirs: DirJob[], options: ScanOptions): Promise<DirResult[]> {
    return Promise.all(dirs.map((dir) => scanDir(dir.path, dir.id, options)))
  }

  async dispose(): Promise<void> {
    // nothing to release
  }
}

/** Scans inside a dedicated worker thread so the main process (and the UI) never block. */
export class WorkerExecutor implements Executor {
  private readonly worker: Worker
  private batchCounter = 0
  private pending: {
    batchId: number
    resolve: (results: DirResult[]) => void
    reject: (error: Error) => void
  } | null = null

  constructor(workerPath: string) {
    this.worker = new Worker(workerPath)
    this.worker.on('message', (message: WorkerResponse) => {
      if (message.type !== 'batchResult' || !this.pending) return
      if (message.batchId !== this.pending.batchId) return
      const { resolve } = this.pending
      this.pending = null
      resolve(message.results)
    })
    const fail = (error: Error): void => {
      if (!this.pending) return
      const { reject } = this.pending
      this.pending = null
      reject(error)
    }
    this.worker.on('error', fail)
    this.worker.on('exit', (code) => fail(new Error(`scan worker exited with code ${code}`)))
  }

  run(dirs: DirJob[], options: ScanOptions): Promise<DirResult[]> {
    return new Promise<DirResult[]>((resolve, reject) => {
      const batchId = ++this.batchCounter
      this.pending = { batchId, resolve, reject }
      const request: WorkerRequest = { type: 'batch', batchId, options, dirs }
      this.worker.postMessage(request)
    })
  }

  async dispose(): Promise<void> {
    await this.worker.terminate()
  }
}
