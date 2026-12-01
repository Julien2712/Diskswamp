import { posix, win32 } from 'node:path'

export type ProtectedReason = 'root' | 'home' | 'system'

export interface SafetyEnv {
  platform: string
  /** The current user's home directory. */
  homeDir: string
}

const POSIX_SYSTEM_DIRS = [
  '/bin', '/sbin', '/lib', '/lib32', '/lib64', '/libx32', '/usr', '/etc', '/boot', '/dev', '/proc', '/sys',
  '/run', '/System', '/private/etc', '/Library/Apple'
]

const WINDOWS_SYSTEM_DIRS = ['windows', 'program files', 'program files (x86)']
/** Safe to clean even though they live under a protected folder. */
const WINDOWS_CLEANABLE = ['windows\\temp', 'windows\\softwaredistribution\\download', 'windows\\logs\\cbs']
const WINDOWS_SYSTEM_FILES = ['$recycle.bin', 'system volume information', 'pagefile.sys', 'hiberfil.sys', 'swapfile.sys', 'recovery', 'boot', 'bootmgr']

function isInside(child: string, parent: string): boolean {
  return child === parent || child.startsWith(parent + '\\')
}

/**
 * Returns why a path must never be deleted from the app, or null when it is allowed.
 * This is a safety net on top of "only things shown by the scan": system folders, drive roots and
 * the user's home folder itself can never be removed, whatever the renderer asks.
 */
export function protectedReason(path: string, env: SafetyEnv): ProtectedReason | null {
  if (env.platform === 'win32') {
    const normalized = win32.normalize(path).replace(/[\\/]+$/, '').toLowerCase()
    const match = /^([a-z]):(?:\\(.*))?$/.exec(normalized)
    if (!match) return 'root'
    const rest = match[2] ?? ''
    if (rest === '') return 'root' // drive root
    const home = win32.normalize(env.homeDir).replace(/[\\/]+$/, '').toLowerCase()
    if (normalized === home || rest === 'users' || rest === 'users\\default' || rest === 'users\\public') return 'home'
    if (WINDOWS_SYSTEM_FILES.includes(rest)) return 'system'
    for (const cleanable of WINDOWS_CLEANABLE) if (isInside(rest, cleanable)) return null
    for (const dir of WINDOWS_SYSTEM_DIRS) if (isInside(rest, dir)) return 'system'
    return null
  }

  const normalized = posix.normalize(path).replace(/\/+$/, '') || '/'
  if (normalized === '/') return 'root'
  const home = posix.normalize(env.homeDir).replace(/\/+$/, '') || '/'
  if (normalized === home || normalized === '/home' || normalized === '/Users') return 'home'
  for (const dir of POSIX_SYSTEM_DIRS) {
    if (normalized === dir || normalized.startsWith(dir + '/')) return 'system'
  }
  return null
}
