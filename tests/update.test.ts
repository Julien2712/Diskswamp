import { describe, expect, it } from 'vitest'
import { checkForUpdate, compareVersions, evaluateRelease, parseVersion } from '../src/main/update/update'

const url = 'https://github.com/Julien2712/Diskswamp/releases/tag/v0.2.0'

describe('update check', () => {
  it('parses and compares versions', () => {
    expect(parseVersion('v1.2.3')).toEqual([1, 2, 3])
    expect(parseVersion('nope')).toBeNull()
    expect(compareVersions([0, 10, 0], [0, 9, 9])).toBeGreaterThan(0)
    expect(compareVersions([1, 0, 0], [1, 0, 0])).toBe(0)
  })

  it('flags only a newer, published release on the project page', () => {
    expect(evaluateRelease('0.1.0', { tag_name: 'v0.2.0', html_url: url })).toMatchObject({ available: true, latest: '0.2.0', url })
    expect(evaluateRelease('0.2.0', { tag_name: 'v0.2.0', html_url: url }).available).toBe(false)
    expect(evaluateRelease('0.3.0', { tag_name: 'v0.2.0', html_url: url }).available).toBe(false)
    expect(evaluateRelease('0.1.0', { tag_name: 'v0.2.0', html_url: url, prerelease: true }).available).toBe(false)
    expect(evaluateRelease('0.1.0', { tag_name: 'v0.2.0', html_url: 'https://evil.example/x' }).available).toBe(false)
    expect(evaluateRelease('0.1.0', null).available).toBe(false)
  })

  it('treats network failures and missing releases as no update', async () => {
    const fail = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch
    expect((await checkForUpdate('0.1.0', fail)).available).toBe(false)
    const notFound = (() => Promise.resolve({ ok: false })) as unknown as typeof fetch
    expect((await checkForUpdate('0.1.0', notFound)).available).toBe(false)
    const ok = (() => Promise.resolve({ ok: true, json: () => Promise.resolve({ tag_name: 'v0.2.0', html_url: url }) })) as unknown as typeof fetch
    expect((await checkForUpdate('0.1.0', ok)).available).toBe(true)
  })
})
