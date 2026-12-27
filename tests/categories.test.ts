import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { CategoriesResult, CategoryId } from '../src/shared/categories'
import { categorize, categoryOfFile, categoryOfName } from '../src/main/categories/categorize'
import { InlineExecutor } from '../src/main/scanner/executor'
import { ScanManager } from '../src/main/scanner/scan-manager'
import { TreeStore } from '../src/main/scanner/tree-store'

const MB = 1024 * 1024
let root: string
let result: CategoriesResult

async function put(rel: string, bytes: number): Promise<void> {
  const path = join(root, rel)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, Buffer.alloc(bytes, 1))
}
const size = (id: CategoryId): number => result.categories.find((c) => c.id === id)?.size ?? 0

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'disksweep-cat-'))
  await put('steamapps/common/Cool Game/data.bin', 3 * MB)
  await put('Program Files/Microsoft Office/o.bin', 2 * MB)
  await put('Program Files/Unknown Tool/t.bin', 2 * MB)
  await put('Users/u/Pictures/a.jpg', 2 * MB)
  await put('Users/u/Pictures/readme-ish', 100) // small file → context category
  await put('Users/u/Videos/clip.mp4', 2 * MB)
  await put('Users/u/Documents/report.pdf', 2 * MB)
  await put('Users/u/Downloads/setup.exe', 2 * MB)
  await put('proj/node_modules/pkg/index.js', 2 * MB)
  await put('misc/blob.xyz', 2 * MB)
  const scan = new ScanManager({ createExecutor: () => new InlineExecutor(), concurrency: 1 }).start(root)
  await scan.done
  result = categorize(scan.store)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('categorize', () => {
  it('puts games, office, media, dev and apps in their categories', () => {
    expect(size('games')).toBe(3 * MB)
    expect(size('office')).toBe(4 * MB) // Microsoft Office folder + report.pdf
    expect(size('apps')).toBe(4 * MB) // Unknown Tool + setup.exe
    expect(size('pictures')).toBe(2 * MB + 100)
    expect(size('videos')).toBe(2 * MB)
    expect(size('dev')).toBe(2 * MB)
    expect(size('other')).toBe(2 * MB)
  })

  it('counts every byte exactly once', () => {
    expect(result.categories.reduce((s, c) => s + c.size, 0)).toBe(result.totalSize)
  })

  it('lists each game of a Steam library installed in Program Files', () => {
    const store = new TreeStore('/x')
    const dirs = [['Program Files (x86)'], ['Steam', 'Foo'], ['steamapps', 'bin'], [], ['common'], [], ['Game A', 'Game B'], [], []]
    dirs.forEach((subdirs, id) => {
      const bytes = id >= 7 ? id * MB : id === 5 || id === 3 ? MB : 0
      store.applyResult({ id, subdirs, bigFiles: [], smallBytes: bytes, smallCount: bytes ? 1 : 0, fileCount: bytes ? 1 : 0, totalBytes: bytes, skippedFiles: 0 })
    })
    const r = categorize(store)
    const names = (id: CategoryId): string[] => r.categories.find((c) => c.id === id)?.items.map((i) => i.name) ?? []
    expect(names('games')).toEqual(['Game B', 'Game A'])
    expect(names('apps')).toEqual(['Foo'])
    expect(r.categories.reduce((n, c) => n + c.size, 0)).toBe(r.totalSize)
  })

  it('lists a game as one folder item and sorts categories by size', () => {
    const games = result.categories.find((c) => c.id === 'games')
    expect(games?.items).toHaveLength(1)
    expect(games?.items[0]).toMatchObject({ name: 'Cool Game', kind: 'dir', size: 3 * MB, platform: 'Steam' })
    const sizes = result.categories.filter((c) => c.id !== 'other').map((c) => c.size)
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a))
    expect(result.categories.at(-1)?.id).toBe('other')
  })
})

describe('game platforms', () => {
  /** Builds a tree holding one 1 MB file in each given folder, and returns "category|platform|name" per folder. */
  const classify = (paths: string[], rootPath = 'C:\\'): string[] => {
    const store = new TreeStore(rootPath)
    interface Dir { [name: string]: Dir }
    const tree: Dir = {}
    for (const path of paths) path.split('/').reduce((dir, name) => (dir[name] ??= {}), tree)
    const add = (id: number, dir: Dir): void => {
      const subdirs = Object.keys(dir)
      const leaf = subdirs.length === 0
      const ids = store.applyResult({ id, subdirs, bigFiles: [], smallBytes: leaf ? MB : 0, smallCount: leaf ? 1 : 0, fileCount: leaf ? 1 : 0, totalBytes: leaf ? MB : 0, skippedFiles: 0 })
      ids.forEach((childId, i) => add(childId, dir[subdirs[i] as string] as Dir))
    }
    add(0, tree)
    const r = categorize(store)
    expect(r.categories.reduce((n, c) => n + c.size, 0)).toBe(r.totalSize)
    return r.categories.flatMap((c) => c.items.map((i) => `${c.id}|${i.platform ?? ''}|${i.name}`)).sort()
  }

  it.each([
    ['Program Files (x86)/Steam/steamapps/common/Portal', 'Steam', 'Portal'],
    ['SteamLibrary/steamapps/common/Portal', 'Steam', 'Portal'],
    ['Program Files/Epic Games/Fortnite', 'Epic Games', 'Fortnite'],
    ['Riot Games/VALORANT', 'Riot Games', 'VALORANT'],
    ['Program Files (x86)/Ubisoft/Ubisoft Game Launcher/games/Far Cry 6', 'Ubisoft', 'Far Cry 6'],
    ['Program Files/EA Games/FC 26', 'EA', 'FC 26'],
    ['Program Files (x86)/Origin Games/The Sims 4', 'EA', 'The Sims 4'],
    ['Program Files (x86)/World of Warcraft', 'Battle.net', 'World of Warcraft'],
    ['Program Files (x86)/Hearthstone', 'Battle.net', 'Hearthstone'],
    ['XboxGames/Halo Infinite', 'Xbox', 'Halo Infinite'],
    ['Program Files (x86)/GOG Galaxy/Games/Gwent', 'GOG', 'Gwent'],
    ['GOG Games/Gwent', 'GOG', 'Gwent'],
    ['Program Files/Rockstar Games/Grand Theft Auto V', 'Rockstar Games', 'Grand Theft Auto V'],
    ['Program Files/HoYoPlay/games/Genshin Impact game', 'HoYoPlay', 'Genshin Impact game'],
    ['Amazon Games/Library/Lost Ark', 'Amazon Games', 'Lost Ark'],
    ['Users/u/AppData/Local/Roblox', 'Roblox', 'Roblox'],
    ['Users/u/AppData/Roaming/.minecraft', 'Minecraft', '.minecraft'],
    ['Jeux/Riot Games/League of Legends', 'Riot Games', 'League of Legends'],
    ['Jeux/Mon Jeu', '', 'Mon Jeu'],
    ['Program Files/Games/Old Game', '', 'Old Game']
  ])('%s', (path, platform, name) => {
    expect(classify([path])).toEqual([`games|${platform}|${name}`])
  })

  it('works when the library itself is what was scanned', () => {
    expect(classify(['Rocket League'], 'D:\\Epic Games')).toEqual(['games|Epic Games|Rocket League'])
  })

  it('is not fooled by names that look like something else', () => {
    // A game stays a game even when it is called like a dev tool; Unreal Engine is a dev tool even at Epic's.
    expect(classify(['SteamLibrary/steamapps/common/Rust', 'Program Files/Epic Games/UE_5.5'])).toEqual(['dev|Epic Games|UE_5.5', 'games|Steam|Rust'])
    expect(classify(['Program Files/Patriot Viper'])).toEqual(['apps||Patriot Viper'])
  })
})

describe('classifiers', () => {
  it('recognises programs by name and files by extension', () => {
    expect(categoryOfName('steam')).toBe('games')
    expect(categoryOfName('microsoft office')).toBe('office')
    expect(categoryOfName('jetbrains')).toBe('dev')
    expect(categoryOfName('some random tool')).toBeNull()
    expect(categoryOfFile('Movie.MKV')).toBe('videos')
    expect(categoryOfFile('pagefile.sys')).toBe('system')
    expect(categoryOfFile('mystery.xyz')).toBeNull()
  })
})
