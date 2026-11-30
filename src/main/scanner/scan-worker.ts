import { parentPort } from 'node:worker_threads'
import { scanDirSync } from './scan-core'
import type { WorkerRequest, WorkerResponse } from './types'

if (!parentPort) throw new Error('scan-worker must run inside a worker thread')
const port = parentPort

port.on('message', (message: WorkerRequest) => {
  if (message.type !== 'batch') return
  const results = message.dirs.map((dir) => scanDirSync(dir.path, dir.id, message.options))
  const response: WorkerResponse = { type: 'batchResult', batchId: message.batchId, results }
  port.postMessage(response)
})
