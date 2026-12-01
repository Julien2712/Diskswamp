import { realpath } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import type { DeleteResult } from '@shared/scan'
import { protectedReason, type SafetyEnv } from './safety'
import type { TreeStore } from './scanner/tree-store'

export interface DeleteDeps {
  /** Moves to the recycle bin / trash. */
  trash: (path: string) => Promise<void>
  /** Irreversible removal. */
  remove: (path: string) => Promise<void>
  /** Resolves symlinks; defaults to `fs.realpath`. */
  realpath?: (path: string) => Promise<string>
}

export interface DeleteOptions {
  permanent: boolean
  scanRunning: boolean
  env: SafetyEnv
}

function sameOrInside(child: string, parent: string, caseInsensitive: boolean, sep: string): boolean {
  const c = caseInsensitive ? child.toLowerCase() : child
  const p = caseInsensitive ? parent.toLowerCase() : parent
  return c === p || c.startsWith(p.endsWith(sep) ? p : p + sep)
}

/** Drops paths that are inside another selected path: deleting the parent already removes them. */
export function dropNested(paths: string[], caseInsensitive: boolean, sep: string): string[] {
  const unique = [...new Set(paths)]
  return unique.filter((p) => !unique.some((other) => other !== p && sameOrInside(p, other, caseInsensitive, sep)))
}

/**
 * Deletes items shown by the scan and keeps the in-memory tree in sync.
 * Refuses anything that is not in the scan, is protected, or is requested while the scan runs.
 * One failure never stops the others.
 */
export async function deleteItems(
  store: TreeStore,
  paths: string[],
  options: DeleteOptions,
  deps: DeleteDeps
): Promise<DeleteResult[]> {
  const win = options.env.platform === 'win32'
  const sep = win ? '\\' : '/'
  const results: DeleteResult[] = []

  for (const path of dropNested(paths, win, sep)) {
    const fail = (code: NonNullable<DeleteResult['error']>['code'], message?: string): void => {
      results.push({ path, ok: false, freedBytes: 0, freedFiles: 0, error: { code, ...(message ? { message } : {}) } })
    }
    if (options.scanRunning) {
      fail('SCAN_RUNNING')
      continue
    }
    const item = store.resolve(path, win)
    if (!item) {
      fail('NOT_IN_SCAN')
      continue
    }
    if (item.kind === 'root' || protectedReason(path, options.env) !== null) {
      fail('PROTECTED')
      continue
    }
    // The tree is a snapshot: make sure no folder above the item was swapped for a link since the scan,
    // otherwise the deletion could land outside the scanned area.
    if (!(await parentIsUnchanged(store.rootPath, path, deps.realpath ?? realpath))) {
      fail('CHANGED')
      continue
    }
    try {
      await (options.permanent ? deps.remove(path) : deps.trash(path))
    } catch (error) {
      fail('FAILED', error instanceof Error ? error.message : String(error))
      continue
    }
    const freed = item.kind === 'dir' ? store.removeDir(item.nodeId) : store.removeBigFile(item.parentId, item.name)
    results.push({ path, ok: true, freedBytes: freed?.bytes ?? 0, freedFiles: freed?.files ?? 0 })
  }
  return results
}

async function parentIsUnchanged(
  rootPath: string,
  path: string,
  resolveReal: (path: string) => Promise<string>
): Promise<boolean> {
  try {
    const parent = dirname(path)
    const expected = join(await resolveReal(rootPath), relative(rootPath, parent))
    return (await resolveReal(parent)) === expected
  } catch {
    return false
  }
}

/** Folder to open when revealing an item in the system file manager. */
export function parentOf(path: string): string {
  return dirname(path)
}
