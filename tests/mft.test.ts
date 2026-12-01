import { closeSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { columnsToDirResults, MftError, scanMft, type MftScanResult } from '../src/main/scanner/mft/mft-scan'
import { applyFixups, parseBootSector, parseRunList } from '../src/main/scanner/mft/ntfs'
import { TreeStore } from '../src/main/scanner/tree-store'
import {
  buildRecord, buildVolume, dir, encodeRuns, file, RECORD_SIZE, type SyntheticRecord
} from './helpers/ntfs-builder'

const OPTIONS = { bigFileBytes: 1000, sizeOnDisk: false }

/** Records by number; the root directory is record 5. */
function volume(records: Record<number, SyntheticRecord>, opts: Parameters<typeof buildVolume>[1] = {}) {
  const max = Math.max(24, ...Object.keys(records).map(Number)) + 1
  const list: (SyntheticRecord | null)[] = Array.from({ length: max }, () => null)
  list[5] = { dir: true, names: [{ parent: 5, name: '.' }] }
  for (const [n, rec] of Object.entries(records)) list[Number(n)] = rec
  return buildVolume(list, opts)
}

function tree(result: MftScanResult): TreeStore {
  const store = new TreeStore('X:\\')
  for (const r of columnsToDirResults(result.columns)) store.applyResult(r)
  return store
}

describe('ntfs parsing primitives', () => {
  it('decodes run lists with negative offsets and sparse runs', () => {
    const encoded = encodeRuns([{ lcn: 1000, length: 8 }, { lcn: -1, length: 4 }, { lcn: 500, length: 300 }])
    expect(parseRunList(encoded, 0, encoded.length)).toEqual([
      { lcn: 1000, length: 8 }, { lcn: -1, length: 4 }, { lcn: 500, length: 300 }
    ])
  })

  it('rejects non-NTFS boot sectors', () => {
    expect(parseBootSector(Buffer.alloc(512))).toBeNull()
  })

  it('detects torn records through the update sequence', () => {
    const ok = buildRecord({ names: [{ parent: 5, name: 'a' }], size: 1 })
    expect(applyFixups(ok, 0, RECORD_SIZE)).toBe(true)
    const bad = buildRecord({ names: [{ parent: 5, name: 'a' }], size: 1, corrupt: true })
    expect(applyFixups(bad, 0, RECORD_SIZE)).toBe(false)
  })
})

describe('scanMft on synthetic volumes', () => {
  it('aggregates files per directory, recursively, with big/small split', () => {
    const { reader } = volume({
      30: dir(5, 'docs'),
      31: dir(30, 'deep'),
      32: file(30, 'a.bin', 5000, { mtimeMs: 1_700_000_000_000 }),
      33: file(30, 'tiny.txt', 100),
      34: file(31, 'b.bin', 2500),
      35: file(5, 'root.txt', 10)
    })
    const result = scanMft(reader, OPTIONS)
    expect(result.files).toBe(4)
    expect(result.dirs).toBe(3)
    expect(result.bytes).toBe(7610)

    const store = tree(result)
    expect(store.getNode(0)?.size).toBe(7610)
    const docs = store.getChildren(0).entries.find((e) => e.name === 'docs')
    expect(docs).toMatchObject({ kind: 'dir', size: 7600, items: 3 })
    const inDocs = store.getChildren(docs?.nodeId ?? -1).entries
    expect(inDocs.map((e) => `${e.kind}:${e.name}`)).toEqual(['file:a.bin', 'dir:deep', 'small:'])
    expect(inDocs[0]?.mtimeMs).toBe(1_700_000_000_000)
    expect(store.getTopFiles(2).map((f) => f.name)).toEqual(['a.bin', 'b.bin'])
  })

  it('prefers the long name over the 8.3 DOS alias and counts hardlinks once', () => {
    const { reader } = volume({
      30: dir(5, 'one'),
      31: dir(5, 'two'),
      32: {
        names: [
          { parent: 30, name: 'LONGFI~1.TXT', namespace: 2 },
          { parent: 30, name: 'long file name.txt', namespace: 1 },
          { parent: 31, name: 'hardlink.txt', namespace: 1 }
        ],
        size: 3000
      }
    })
    const store = tree(scanMft(reader, OPTIONS))
    const one = store.getChildren(0).entries.find((e) => e.name === 'one')
    expect(store.getChildren(one?.nodeId ?? -1).entries[0]?.name).toBe('long file name.txt')
    expect(store.getNode(0)?.size).toBe(3000)
  })

  it('ignores deleted records, extension records, and junctions/symlinks to directories', () => {
    const { reader } = volume({
      30: dir(5, 'real'),
      31: dir(5, 'junction', { names: [{ parent: 5, name: 'junction', reparse: true }] }),
      32: file(31, 'inside-junction.bin', 9999),
      33: file(30, 'deleted.bin', 7777, { inUse: false }),
      34: file(30, 'ext.bin', 8888, { base: 35 }),
      35: file(30, 'kept.bin', 1234)
    })
    const store = tree(scanMft(reader, OPTIONS))
    expect(store.getNode(0)?.size).toBe(1234)
    expect(store.getChildren(0).entries.map((e) => e.name)).toEqual(['real'])
  })

  it('falls back to the size cached in $FILE_NAME when $DATA lives in an extension record', () => {
    const { reader } = volume({
      30: { names: [{ parent: 5, name: 'huge.bin', cachedSize: 123456 }], attrList: true }
    })
    expect(scanMft(reader, OPTIONS).bytes).toBe(123456)
  })

  it('uses the real size from the extension record that holds $DATA', () => {
    const { reader } = volume({
      30: { names: [{ parent: 5, name: 'game.pak', cachedSize: 0 }], attrList: true },
      31: { base: 30, size: 5_000_000 },
      32: { names: [{ parent: 5, name: 'later.bin', cachedSize: 10 }], attrList: true }
    })
    // The extension record may also precede its base record.
    const result = scanMft(reader, { ...OPTIONS, bigFileBytes: 1_000_000 })
    expect(result.bytes).toBe(5_000_000 + 10)
    expect(result.files).toBe(2)
    const store = tree(result)
    expect(store.getChildren(0).entries.find((e) => e.kind === 'file')).toMatchObject({ name: 'game.pak', size: 5_000_000 })
  })

  it('handles resident data and the size-on-disk option', () => {
    const records = {
      30: file(5, 'res.txt', 200, { resident: true }),
      31: file(5, 'sparse.bin', 1_000_000, { alloc: 4096 })
    }
    expect(scanMft(volume(records).reader, OPTIONS).bytes).toBe(1_000_200)
    expect(scanMft(volume(records).reader, { ...OPTIONS, sizeOnDisk: true }).bytes).toBe(200 + 4096)
  })

  it('skips corrupt records and reports them', () => {
    const { reader } = volume({
      30: file(5, 'ok.bin', 1000),
      31: file(5, 'torn.bin', 5000, { corrupt: true })
    })
    const result = scanMft(reader, OPTIONS)
    expect(result.corruptRecords).toBe(1)
    expect(result.bytes).toBe(1000)
  })

  it('reads a fragmented $MFT (several runs and a sparse hole) in order', () => {
    const records: Record<number, SyntheticRecord> = {}
    for (let i = 30; i < 30 + 64; i++) records[i] = file(5, `f${i}.bin`, 100 + i)
    // 94 records = 24 clusters (4 records each): 8 on disk, a 2-cluster hole (records 32-39), then 6 + 8
    const { reader } = volume(records, {
      mftRuns: [{ lcn: 16, length: 8 }, { lcn: -1, length: 2 }, { lcn: 100, length: 6 }, { lcn: 40, length: 8 }]
    })
    const result = scanMft(reader, OPTIONS)
    const present = Object.keys(records).map(Number).filter((n) => n < 32 || n >= 40)
    expect(result.files).toBe(present.length)
    expect(result.bytes).toBe(present.reduce((sum, n) => sum + 100 + n, 0))
  })

  it('only issues sector-aligned reads (required on raw volumes)', () => {
    const { reader, reads } = volume({ 30: file(5, 'a', 1) })
    scanMft(reader, OPTIONS)
    for (const r of reads) {
      expect(r.position % 512).toBe(0)
      expect(r.length % 512).toBe(0)
    }
  })

  it('throws typed errors for non-NTFS volumes and cancellation', () => {
    expect(() => scanMft({ read: (_p, b) => (b.fill(0), b.length) }, OPTIONS)).toThrowError(MftError)
    const { reader } = volume({ 30: file(5, 'a', 1) })
    expect(() => scanMft(reader, OPTIONS, { isCancelled: () => true })).toThrowError(/Cancelled/)
  })

  it('reports progress', () => {
    const { reader } = volume({ 30: file(5, 'a', 1) })
    const seen: number[] = []
    scanMft(reader, OPTIONS, { onProgress: (p) => seen.push(p.recordsDone) })
    expect(seen.at(-1)).toBeGreaterThan(24)
  })
})

describe('scanMft on a real NTFS image (created with mkntfs + ntfs-3g)', () => {
  it('matches the classic scanner on every folder', () => {
    const dirPath = mkdtempSync(join(tmpdir(), 'disksweep-ntfs-'))
    const imgPath = join(dirPath, 'volume.img')
    try {
      writeFileSync(imgPath, gunzipSync(readFileSync(join(__dirname, 'fixtures/ntfs-small.img.gz'))))
      const expected = JSON.parse(
        readFileSync(join(__dirname, 'fixtures/ntfs-small.expected.json'), 'utf8')
      ) as Record<string, [number, number]>

      const fd = openSync(imgPath, 'r')
      let result: MftScanResult
      try {
        result = scanMft({ read: (pos, buf) => readSync(fd, buf, 0, buf.length, pos) }, { bigFileBytes: 1024 * 1024, sizeOnDisk: false })
      } finally {
        closeSync(fd)
      }
      expect(result.corruptRecords).toBe(0)

      const store = tree(result)
      const rootDirs = store.getChildren(0).entries
      const data = rootDirs.find((e) => e.name === 'data')
      expect(data).toBeDefined()

      const actual: Record<string, [number, number]> = {}
      const walk = (id: number, path: string): void => {
        const node = store.getNode(id)
        if (!node) return
        actual[path] = [node.size, node.files]
        for (const c of node.childIds) walk(c, `${path}/${store.getNode(c)?.name ?? ''}`)
      }
      walk(data?.nodeId ?? -1, 'data')
      expect(actual).toEqual(expected)
    } finally {
      rmSync(dirPath, { recursive: true, force: true })
    }
  })
})
