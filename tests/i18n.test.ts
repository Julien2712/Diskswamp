import { describe, expect, it } from 'vitest'
import en from '../src/renderer/src/i18n/en.json'
import fr from '../src/renderer/src/i18n/fr.json'

function flatKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return typeof value === 'object' && value !== null
      ? flatKeys(value as Record<string, unknown>, path)
      : [path]
  })
}

describe('i18n catalogs', () => {
  it('French and English expose exactly the same keys', () => {
    expect(flatKeys(fr).sort()).toEqual(flatKeys(en).sort())
  })

  it('has no empty translation', () => {
    for (const catalog of [fr, en]) {
      const values = JSON.stringify(catalog).match(/:\s*""/g)
      expect(values).toBeNull()
    }
  })
})
