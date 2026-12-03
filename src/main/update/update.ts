import type { UpdateInfo } from '@shared/update'

export const RELEASES_API = 'https://api.github.com/repos/Julien2712/Diskswamp/releases/latest'
const RELEASE_URL_PREFIX = 'https://github.com/Julien2712/Diskswamp/'

/** "v1.2.3" / "1.2.3-beta.1" → [1,2,3]; null if it is not a version. */
export function parseVersion(text: string): number[] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(text.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

/** > 0 when a is newer than b. */
export function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/** Interprets GitHub's "latest release" JSON. Drafts, prereleases and foreign URLs never count. */
export function evaluateRelease(current: string, release: unknown): UpdateInfo {
  const none: UpdateInfo = { available: false, current, latest: current, url: '' }
  if (!release || typeof release !== 'object') return none
  const r = release as { tag_name?: unknown; html_url?: unknown; draft?: unknown; prerelease?: unknown }
  if (r.draft === true || r.prerelease === true || typeof r.tag_name !== 'string') return none
  const latest = parseVersion(r.tag_name)
  const now = parseVersion(current)
  if (!latest || !now) return none
  const url = typeof r.html_url === 'string' && r.html_url.startsWith(RELEASE_URL_PREFIX) ? r.html_url : ''
  return { available: compareVersions(latest, now) > 0 && url !== '', current, latest: latest.join('.'), url }
}

/** Asks GitHub for the latest release. Any failure (offline, no release yet, rate limit) means "no update". */
export async function checkForUpdate(current: string, fetchFn: typeof fetch = fetch): Promise<UpdateInfo> {
  try {
    const res = await fetchFn(RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'DiskSweep' },
      signal: AbortSignal.timeout(8000)
    })
    if (!res.ok) return evaluateRelease(current, null)
    return evaluateRelease(current, await res.json())
  } catch {
    return evaluateRelease(current, null)
  }
}
