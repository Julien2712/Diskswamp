import { parentPort } from 'node:worker_threads'
import { scanDir } from './scan-core'
import type { WorkerRequest, WorkerResponse } from './types'

if (!parentPort) throw new Error('scan-worker must run inside a worker thread')
const port = parentPort

port.on('message', (message: WorkerRequest) => {
  if (message.type !== 'batch') return
  void Promise.all(message.dirs.map((dir) => scanDir(dir.path, dir.id, message.options))).then(
    (results) => {
      const response: WorkerResponse = { type: 'batchResult', batchId: message.batchId, results }
      port.postMessage(response)
    }
  )
})
