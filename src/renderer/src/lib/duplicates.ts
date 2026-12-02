import type { DuplicateGroup } from '@shared/duplicates'

export type KeepStrategy = 'oldest' | 'newest' | 'shortest-path'

/** The file of a group to keep under a strategy. Ties keep the first listed. */
export function pickKeep(group: DuplicateGroup, strategy: KeepStrategy): string {
  const files = group.files
  let best = files[0]
  for (const file of files) {
    if (!best) break
    if (strategy === 'oldest' && file.mtimeMs > 0 && (best.mtimeMs <= 0 || file.mtimeMs < best.mtimeMs)) best = file
    else if (strategy === 'newest' && file.mtimeMs > best.mtimeMs) best = file
    else if (strategy === 'shortest-path' && file.path.length < best.path.length) best = file
  }
  return best?.path ?? ''
}

/** Paths to delete so that exactly one file per group is kept. */
export function selectAllButOne(groups: DuplicateGroup[], strategy: KeepStrategy): Set<string> {
  const selected = new Set<string>()
  for (const group of groups) {
    const keep = pickKeep(group, strategy)
    for (const file of group.files) if (file.path !== keep) selected.add(file.path)
  }
  return selected
}

/** Bytes freed by deleting the selected files. */
export function selectedBytes(groups: DuplicateGroup[], selected: Set<string>): number {
  let total = 0
  for (const group of groups) for (const file of group.files) if (selected.has(file.path)) total += group.size
  return total
}

/** True when checking `path` would leave a group without any kept copy. */
export function wouldDeleteAll(group: DuplicateGroup, selected: Set<string>, path: string): boolean {
  return group.files.every((f) => f.path === path || selected.has(f.path))
}

/** Removes deleted files from the results; groups left with a single file disappear. */
export function withoutPaths(groups: DuplicateGroup[], removed: Set<string>): DuplicateGroup[] {
  return groups
    .map((g) => ({ ...g, files: g.files.filter((f) => !removed.has(f.path)) }))
    .filter((g) => g.files.length > 1)
}
