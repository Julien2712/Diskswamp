import type { CacheRisk } from '@shared/insights'

export type Platform = 'win32' | 'darwin' | 'linux'

export interface CacheDef {
  /** Translation key suffix: `insights.caches.<id>.name` / `.desc`. */
  id: string
  risk: CacheRisk
  /**
   * Path templates per platform. `~` = home, `%NAME%` = environment variable (Windows),
   * `*` = any single folder name (browser profiles, app sandboxes...).
   */
  paths: Partial<Record<Platform, string[]>>
}

const CHROMIUM_PROFILES = ['Cache', 'Code Cache', 'GPUCache']

const chromium = (base: string): string[] => CHROMIUM_PROFILES.map((c) => `${base}\\User Data\\*\\${c}`)

/**
 * Well-known folders that applications rebuild by themselves or that can be downloaded again.
 * Kept deliberately conservative: nothing that holds user documents or settings.
 */
export const CACHE_CATALOG: CacheDef[] = [
  // --- Windows system and user temp
  { id: 'userTemp', risk: 'safe', paths: { win32: ['%TEMP%', '%LOCALAPPDATA%\\Temp'] } },
  { id: 'windowsTemp', risk: 'safe', paths: { win32: ['%SYSTEMDRIVE%\\Windows\\Temp'] } },
  { id: 'windowsUpdate', risk: 'safe', paths: { win32: ['%SYSTEMDRIVE%\\Windows\\SoftwareDistribution\\Download'] } },
  { id: 'windowsOld', risk: 'caution', paths: { win32: ['%SYSTEMDRIVE%\\Windows.old'] } },
  { id: 'crashDumps', risk: 'safe', paths: { win32: ['%LOCALAPPDATA%\\CrashDumps', '%SYSTEMDRIVE%\\ProgramData\\Microsoft\\Windows\\WER\\ReportArchive'] } },
  { id: 'inetCache', risk: 'safe', paths: { win32: ['%LOCALAPPDATA%\\Microsoft\\Windows\\INetCache'] } },
  // --- Browsers
  { id: 'chrome', risk: 'safe', paths: { win32: chromium('%LOCALAPPDATA%\\Google\\Chrome'), darwin: ['~/Library/Caches/Google/Chrome'], linux: ['~/.cache/google-chrome'] } },
  { id: 'edge', risk: 'safe', paths: { win32: chromium('%LOCALAPPDATA%\\Microsoft\\Edge'), darwin: ['~/Library/Caches/Microsoft Edge'], linux: ['~/.cache/microsoft-edge'] } },
  { id: 'brave', risk: 'safe', paths: { win32: chromium('%LOCALAPPDATA%\\BraveSoftware\\Brave-Browser'), linux: ['~/.cache/BraveSoftware'] } },
  { id: 'firefox', risk: 'safe', paths: { win32: ['%LOCALAPPDATA%\\Mozilla\\Firefox\\Profiles\\*\\cache2'], darwin: ['~/Library/Caches/Firefox'], linux: ['~/.cache/mozilla/firefox'] } },
  // --- Developer tools
  { id: 'npm', risk: 'safe', paths: { win32: ['%LOCALAPPDATA%\\npm-cache'], darwin: ['~/.npm/_cacache'], linux: ['~/.npm/_cacache'] } },
  { id: 'yarn', risk: 'safe', paths: { win32: ['%LOCALAPPDATA%\\Yarn\\Cache'], darwin: ['~/Library/Caches/Yarn'], linux: ['~/.cache/yarn'] } },
  { id: 'pnpm', risk: 'safe', paths: { win32: ['%LOCALAPPDATA%\\pnpm\\store'], darwin: ['~/Library/pnpm/store'], linux: ['~/.local/share/pnpm/store'] } },
  { id: 'pip', risk: 'safe', paths: { win32: ['%LOCALAPPDATA%\\pip\\Cache'], darwin: ['~/Library/Caches/pip'], linux: ['~/.cache/pip'] } },
  { id: 'gradle', risk: 'caution', paths: { win32: ['~/.gradle/caches'], darwin: ['~/.gradle/caches'], linux: ['~/.gradle/caches'] } },
  { id: 'maven', risk: 'caution', paths: { win32: ['~/.m2/repository'], darwin: ['~/.m2/repository'], linux: ['~/.m2/repository'] } },
  { id: 'nuget', risk: 'caution', paths: { win32: ['~/.nuget/packages'], darwin: ['~/.nuget/packages'], linux: ['~/.nuget/packages'] } },
  { id: 'cargo', risk: 'caution', paths: { win32: ['~/.cargo/registry'], darwin: ['~/.cargo/registry'], linux: ['~/.cargo/registry'] } },
  { id: 'huggingface', risk: 'caution', paths: { win32: ['~/.cache/huggingface'], darwin: ['~/.cache/huggingface'], linux: ['~/.cache/huggingface'] } },
  { id: 'xcodeDerived', risk: 'safe', paths: { darwin: ['~/Library/Developer/Xcode/DerivedData'] } },
  { id: 'xcodeDevice', risk: 'caution', paths: { darwin: ['~/Library/Developer/Xcode/iOS DeviceSupport'] } },
  { id: 'vscode', risk: 'safe', paths: {
    win32: ['%APPDATA%\\Code\\Cache', '%APPDATA%\\Code\\CachedData', '%APPDATA%\\Code\\Service Worker\\CacheStorage'],
    darwin: ['~/Library/Application Support/Code/Cache', '~/Library/Application Support/Code/CachedData'],
    linux: ['~/.config/Code/Cache', '~/.config/Code/CachedData'] } },
  // --- Apps
  { id: 'discord', risk: 'safe', paths: { win32: ['%APPDATA%\\discord\\Cache', '%APPDATA%\\discord\\Code Cache'], linux: ['~/.config/discord/Cache'] } },
  { id: 'spotify', risk: 'safe', paths: { win32: ['%LOCALAPPDATA%\\Spotify\\Data', '%LOCALAPPDATA%\\Spotify\\Storage'], darwin: ['~/Library/Caches/com.spotify.client'], linux: ['~/.cache/spotify'] } },
  // --- macOS / Linux user-level caches and trash
  { id: 'macCaches', risk: 'safe', paths: { darwin: ['~/Library/Caches'] } },
  { id: 'macLogs', risk: 'safe', paths: { darwin: ['~/Library/Logs'] } },
  { id: 'mailDownloads', risk: 'safe', paths: { darwin: ['~/Library/Containers/com.apple.mail/Data/Library/Mail Downloads'] } },
  { id: 'linuxCache', risk: 'safe', paths: { linux: ['~/.cache'] } },
  { id: 'flatpak', risk: 'safe', paths: { linux: ['~/.var/app/*/cache'] } },
  { id: 'trash', risk: 'safe', paths: { darwin: ['~/.Trash'], linux: ['~/.local/share/Trash'] } }
]

/** Folder names that are almost always regenerable build/dependency output. */
export const DEV_FOLDER_NAMES = ['node_modules', '__pycache__', '.pytest_cache', '.tox', '.gradle', '.next', '.nuxt', '.parcel-cache', '.turbo']

export interface ExpandContext {
  platform: Platform
  homeDir: string
  env: Record<string, string | undefined>
}

/** Resolves `~` and `%VAR%` in a template. Returns null when a variable is unknown. */
export function expandTemplate(template: string, ctx: ExpandContext): string | null {
  let out = template
  if (out === '~' || out.startsWith('~/') || out.startsWith('~\\')) out = ctx.homeDir + out.slice(1)
  let missing = false
  out = out.replace(/%([A-Za-z0-9_]+)%/g, (_match, name: string) => {
    const value = ctx.env[name] ?? ctx.env[name.toUpperCase()]
    if (!value) missing = true
    return value ?? ''
  })
  if (missing) return null
  const sep = ctx.platform === 'win32' ? '\\' : '/'
  return out.replace(/[\\/]+/g, sep)
}
