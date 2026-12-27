import { extname } from 'node:path'
import { CATEGORY_IDS, type CategoriesResult, type CategoryId, type CategoryItem, type CategorySummary } from '@shared/categories'
import type { DirNode, TreeStore } from '../scanner/tree-store'
import { gameLibraryAt, isPlatformFolder, platformOfTitle } from './games'

export interface CategorizeOptions {
  /** Max items kept per category (largest first). */
  itemsPerCategory: number
}

export const DEFAULT_CATEGORY_OPTIONS: CategorizeOptions = { itemsPerCategory: 150 }

const EXTENSIONS: Record<string, CategoryId> = {}
function ext(category: CategoryId, list: string): void {
  for (const e of list.split(' ')) EXTENSIONS[e] = category
}
ext('videos', 'mp4 mkv avi mov wmv webm m4v flv mpg mpeg ts m2ts')
ext('music', 'mp3 flac wav aac ogg m4a wma opus aiff')
ext('pictures', 'jpg jpeg png gif bmp webp heic heif tif tiff raw cr2 cr3 nef arw dng psd ai xcf')
ext('office', 'doc docx xls xlsx ppt pptx pdf odt ods odp rtf csv txt md epub')
ext('archives', 'zip rar 7z tar gz tgz bz2 xz zst iso img dmg vhd vhdx vmdk vdi ova qcow2 wim esd')
ext('apps', 'exe msi msix appx apk deb rpm appimage pkg')
ext('system', 'sys dmp etl mui')
ext('games', 'pak vpk bsa ba2 wad rpf')

const SYSTEM_FILES = new Set(['pagefile.sys', 'hiberfil.sys', 'swapfile.sys', 'dumpstack.log', 'dumpstack.log.tmp'])

/** Keywords of installed program folder names → category. First match wins, so keep specific ones first. */
const NAME_KEYWORDS: [RegExp, CategoryId][] = [
  [/steam|epic games|epicgames|\briot\b|valorant|league of legends|battle\.net|blizzard|ubisoft|ea games|electronic arts|\borigin\b|\bgog\b|rockstar|minecraft|xbox|fortnite|roblox|genshin|call of duty|counter-strike|\bdota\b|\bapex\b|cyberpunk|witcher|elden|baldur|hogwarts|\bgta\b|fifa|forza|diablo|overwatch|warcraft|battlefield|palworld|lethal company|rocket league|hearthstone|starcraft|honkai|hoyoplay|amazon games|curseforge/, 'games'],
  [/photoshop|lightroom|illustrator|gimp|affinity|paint\.net|krita|figma|canva|blender/, 'pictures'],
  [/premiere|after effects|davinci|obs|vlc|handbrake|camtasia|filmora|capcut|kdenlive|shotcut|plex|kodi/, 'videos'],
  [/spotify|audacity|fl studio|ableton|itunes|musicbee|foobar|deezer/, 'music'],
  [/microsoft office|^office|libreoffice|openoffice|onlyoffice|acrobat|foxit|wps|notion|obsidian|evernote|onenote|word|excel|powerpoint|outlook/, 'office'],
  [/visual studio|vs code|vscode|code - |jetbrains|intellij|pycharm|webstorm|android|git|nodejs|node\.js|docker|python|\bjava|jdk|postman|unity|unreal|rust|golang|\bgo\b|cmake|mingw|msys|wsl|cursor|sublime|notepad\+\+/, 'dev'],
  [/windows|microsoft\.net|dotnet|common files|windowsapps|modifiablewindowsapps|nvidia|amd|intel|realtek|driver/, 'system']
]

export function categoryOfName(lowerName: string): CategoryId | null {
  for (const [pattern, category] of NAME_KEYWORDS) if (pattern.test(lowerName)) return category
  return null
}

export function categoryOfFile(name: string): CategoryId | null {
  const lower = name.toLowerCase()
  if (SYSTEM_FILES.has(lower)) return 'system'
  const extension = extname(lower).slice(1)
  return EXTENSIONS[extension] ?? null
}

/** Folders whose direct children are each an installed program, with the category used when no keyword matches. */
const CONTAINERS: [RegExp, CategoryId][] = [
  [/\/program files( \(x86\))?$/, 'apps'],
  [/\/appdata\/local\/programs$/, 'apps'],
  [/\/applications$/, 'apps']
]

/** Last names of the patterns above: spares most folders the regular expressions. */
const CONTAINER_NAMES = new Set(['program files', 'program files (x86)', 'programs', 'applications'])

/** Unreal Engine versions are installed next to Epic's games. */
const ENGINE = /^ue_\d/

/** Folders that count as one whole item, whatever is inside. `atRoot` rules only apply right under a drive root. */
const WHOLE_BY_NAME: Record<string, CategoryId> = {
  node_modules: 'dev', '.git': 'dev', '.gradle': 'dev', '.m2': 'dev', '.cargo': 'dev', '.rustup': 'dev', __pycache__: 'dev', '.venv': 'dev', venv: 'dev',
  '.cache': 'caches', cache: 'caches', caches: 'caches', temp: 'caches', tmp: 'caches', crashdumps: 'caches', gpucache: 'caches', 'code cache': 'caches',
  '.npm': 'caches', '.nuget': 'caches', '.docker': 'dev', '.steam': 'games', '$recycle.bin': 'system', '.trash': 'caches'
}
const WHOLE_AT_ROOT: Record<string, CategoryId> = {
  windows: 'system', 'windows.old': 'system', programdata: 'system', 'system volume information': 'system', recovery: 'system',
  '$windows.~bt': 'system', '$windows.~ws': 'system', '$sysreset': 'system',
  usr: 'system', var: 'system', etc: 'system', lib: 'system', lib64: 'system', bin: 'system', sbin: 'system', boot: 'system', snap: 'system', opt: 'apps',
  system: 'system', library: 'system', private: 'system'
}

/** User folders that give their (unclassified) files a default category. */
const CONTEXT_BY_NAME: Record<string, CategoryId> = {
  pictures: 'pictures', images: 'pictures', photos: 'pictures', 'camera roll': 'pictures', screenshots: 'pictures',
  videos: 'videos', movies: 'videos', films: 'videos', captures: 'videos',
  music: 'music', musique: 'music',
  documents: 'office',
  'my games': 'games', 'saved games': 'games'
}

interface Acc {
  size: number
  count: number
  items: CategoryItem[]
}

/**
 * Splits everything the scan found into categories. Each byte is counted exactly once:
 * a folder recognised as a whole (a game, `node_modules`, `Windows`…) is one item; otherwise we
 * descend and sort big files by extension, with small files going to the folder's context category.
 */
export function categorize(store: TreeStore, options: CategorizeOptions = DEFAULT_CATEGORY_OPTIONS): CategoriesResult {
  const acc = new Map<CategoryId, Acc>(CATEGORY_IDS.map((id) => [id, { size: 0, count: 0, items: [] }]))
  const root = store.nodes[store.rootId]
  const rootPath = store.rootPath
  const atDriveRoot = /^[a-z]:[\\/]*$/i.test(rootPath) || rootPath === '/'

  const add = (category: CategoryId, item: CategoryItem | null, size: number, count: number): void => {
    const a = acc.get(category)
    if (!a) return
    a.size += size
    a.count += count
    if (item) a.items.push(item)
  }

  const wholeDir = (node: DirNode, path: string, category: CategoryId, platform?: string | null): void => {
    add(category, { path, name: node.name, kind: 'dir', size: node.size, items: node.files, mtimeMs: null, ...(platform ? { platform } : {}) }, node.size, node.files)
  }

  const visit = (node: DirNode, path: string, normalized: string, depth: number, context: CategoryId): void => {
    // Own files first.
    for (const file of node.bigFiles) {
      const category = categoryOfFile(file.name) ?? context
      add(category, { path: join(path, file.name), name: file.name, kind: 'file', size: file.size, items: 1, mtimeMs: file.mtimeMs }, file.size, 1)
    }
    if (node.smallCount > 0) add(context, null, node.smallBytes, node.smallCount)

    const library = gameLibraryAt(normalized)
    const container = CONTAINER_NAMES.has(normalized.slice(normalized.lastIndexOf('/') + 1)) ? CONTAINERS.find(([pattern]) => pattern.test(normalized)) : undefined
    for (const childId of node.childIds) {
      const child = store.nodes[childId]
      if (!child || child.removed) continue
      const lower = child.name.toLowerCase()
      const childPath = join(path, child.name)
      const childNormalized = `${normalized}/${lower}`
      if (isPlatformFolder(lower) || (!library && gameLibraryAt(childNormalized))) {
        visit(child, childPath, childNormalized, depth + 1, 'games')
        continue
      }
      const platform = platformOfTitle(lower)
      if (library || platform) {
        wholeDir(child, childPath, library && ENGINE.test(lower) ? 'dev' : 'games', library?.platform ?? platform)
        continue
      }
      if (container) {
        wholeDir(child, childPath, categoryOfName(lower) ?? container[1])
        continue
      }
      const whole = WHOLE_BY_NAME[lower] ?? (atDriveRoot && depth === 0 ? WHOLE_AT_ROOT[lower] : undefined)
      if (whole) {
        wholeDir(child, childPath, whole)
        continue
      }
      visit(child, childPath, childNormalized, depth + 1, CONTEXT_BY_NAME[lower] ?? context)
    }
  }

  if (root) visit(root, rootPath, normalize(rootPath), 0, 'other')

  const categories: CategorySummary[] = []
  for (const [id, a] of acc) {
    if (a.size <= 0) continue
    a.items.sort((x, y) => y.size - x.size)
    categories.push({ id, size: a.size, itemCount: a.count, items: a.items.slice(0, options.itemsPerCategory) })
  }
  categories.sort((x, y) => (x.id === 'other' ? 1 : y.id === 'other' ? -1 : y.size - x.size))
  return { rootPath, totalSize: root?.size ?? 0, categories }
}

function normalize(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}

function join(base: string, name: string): string {
  const sep = base.includes('\\') ? '\\' : '/'
  return base.endsWith(sep) ? base + name : base + sep + name
}
