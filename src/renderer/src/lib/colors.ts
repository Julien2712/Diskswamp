/** True when the UI is currently rendered with the dark theme. */
export function isDarkTheme(): boolean {
  const root = document.documentElement
  if (root.dataset['theme'] === 'dark') return true
  if (root.dataset['theme'] === 'light') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Stable, pleasant colour per folder name, tuned for the current theme. */
export function folderColor(name: string, dark: boolean): string {
  const hue = (hash(name) % 12) * 30 + 200 // blue → violet → pink → orange family, never plain red/green
  return dark ? `hsl(${hue % 360} 45% 38%)` : `hsl(${hue % 360} 55% 62%)`
}

export function fileColor(dark: boolean): string {
  return dark ? 'hsl(38 70% 42%)' : 'hsl(38 90% 62%)'
}

export function smallColor(dark: boolean): string {
  return dark ? 'hsl(215 12% 32%)' : 'hsl(215 14% 72%)'
}
