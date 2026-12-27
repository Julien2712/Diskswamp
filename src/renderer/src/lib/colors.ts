/** True when the UI is currently rendered with the dark theme. */
export function isDarkTheme(): boolean {
  const root = document.documentElement
  if (root.dataset['theme'] === 'dark') return true
  if (root.dataset['theme'] === 'light') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/** Hue and saturation of each top-level branch, by rank: neighbours are always easy to tell apart. */
const BRANCHES: [number, number][] = [
  [243, 58], [24, 72], [168, 52], [330, 56], [200, 66], [46, 72], [280, 48], [140, 40], [4, 58], [220, 34]
]

/** Colour of a treemap cell: one hue per branch, a step lighter or darker at each level. */
export function branchColor(branch: number | null, depth: number, kind: 'dir' | 'file' | 'small', dark: boolean): string {
  if (branch === null) return dark ? `hsl(224 14% ${17 + depth * 2.5}%)` : `hsl(224 20% ${90 - depth * 2.5}%)`
  const [hue, saturation] = BRANCHES[branch % BRANCHES.length] as [number, number]
  const step = Math.min(depth, 5)
  const s = kind === 'small' ? saturation * 0.35 : saturation
  const l = dark ? 27 + step * 4.5 + (kind === 'file' ? 5 : 0) : 84 - step * 4 - (kind === 'file' ? 5 : 0)
  return `hsl(${hue} ${s.toFixed(0)}% ${l}%)`
}
