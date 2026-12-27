const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const
const UNITS_FR = ['o', 'Ko', 'Mo', 'Go', 'To', 'Po'] as const

/** Formats a byte count (base 1024, like Windows Explorer) with locale-aware decimals. */
export function formatBytes(bytes: number, locale = 'en'): string {
  const units = locale.startsWith('fr') ? UNITS_FR : UNITS
  if (!Number.isFinite(bytes) || bytes <= 0) return `0\u00a0${units[0]}`
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1)
  const value = bytes / 1024 ** exponent
  const digits = exponent === 0 || value >= 100 ? 0 : value >= 10 ? 1 : 2
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits
  }).format(value)
  return `${formatted}\u00a0${units[exponent]}`
}

/** Used share of a drive, clamped to 0..100. */
export function usedPercent(usedBytes: number, totalBytes: number): number {
  if (totalBytes <= 0) return 0
  return Math.min(100, Math.max(0, (usedBytes / totalBytes) * 100))
}

/** Archives and some tools store no real date (1970, 1979, 1980…): such an age means nothing. */
export function isRealDate(mtimeMs: number | null): mtimeMs is number {
  return mtimeMs !== null && mtimeMs >= Date.UTC(1990, 0, 1)
}

/** "3 months ago" style age of a timestamp, in the given locale. */
export function formatAge(mtimeMs: number, now: number, locale = 'en'): string {
  const days = Math.max(0, Math.round((now - mtimeMs) / 86_400_000))
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (days < 30) return rtf.format(-days, 'day')
  if (days < 365) return rtf.format(-Math.round(days / 30), 'month')
  return rtf.format(-Math.round(days / 365), 'year')
}
