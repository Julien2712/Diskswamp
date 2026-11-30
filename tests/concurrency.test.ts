import { describe, expect, it } from 'vitest'
import { chooseConcurrency } from '../src/main/scanner/concurrency'

describe('chooseConcurrency', () => {
  it('oversubscribes on Windows to hide I/O latency', () => {
    expect(chooseConcurrency(4, 'win32')).toBe(8)
    expect(chooseConcurrency(2, 'win32')).toBe(6)
    expect(chooseConcurrency(32, 'win32')).toBe(16)
  })

  it('keeps one core free on macOS/Linux', () => {
    expect(chooseConcurrency(8, 'linux')).toBe(7)
    expect(chooseConcurrency(2, 'darwin')).toBe(2)
    expect(chooseConcurrency(64, 'linux')).toBe(8)
  })

  it('honours DISKSWEEP_WORKERS and ignores invalid values', () => {
    expect(chooseConcurrency(4, 'win32', { DISKSWEEP_WORKERS: '12' })).toBe(12)
    expect(chooseConcurrency(4, 'win32', { DISKSWEEP_WORKERS: '999' })).toBe(64)
    expect(chooseConcurrency(4, 'win32', { DISKSWEEP_WORKERS: 'abc' })).toBe(8)
    expect(chooseConcurrency(4, 'win32', { DISKSWEEP_WORKERS: '0' })).toBe(8)
  })
})
