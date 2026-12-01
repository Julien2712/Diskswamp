export type ThemePreference = 'system' | 'light' | 'dark'
export const THEME_KEY = 'disksweep.theme'
export const THEME_EVENT = 'disksweep:theme'

export function loadThemePreference(): ThemePreference {
  try {
    const value = localStorage.getItem(THEME_KEY)
    return value === 'light' || value === 'dark' ? value : 'system'
  } catch {
    return 'system'
  }
}

export function resolveTheme(preference: ThemePreference): 'light' | 'dark' {
  if (preference !== 'system') return preference
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** Applies the theme to <html> and tells canvas-based views to redraw. */
export function applyTheme(preference: ThemePreference): void {
  document.documentElement.dataset['theme'] = resolveTheme(preference)
  window.dispatchEvent(new Event(THEME_EVENT))
}

export function saveThemePreference(preference: ThemePreference): void {
  try {
    localStorage.setItem(THEME_KEY, preference)
  } catch {
    // per-viewer convenience only
  }
  applyTheme(preference)
}
