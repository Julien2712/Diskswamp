/** Where the big game platforms install games, and folder names of games that can be recognised anywhere. */

export interface Library {
  /** End of the path of a folder whose direct children are each one game (lower case, '/' separators). */
  suffix: string
  /** Platform shown next to the game; null for a plain "Games" folder. */
  platform: string | null
}

const LIBRARIES: Library[] = [
  { suffix: 'steamapps/common', platform: 'Steam' },
  { suffix: 'epic games', platform: 'Epic Games' },
  { suffix: 'riot games', platform: 'Riot Games' },
  { suffix: 'ubisoft game launcher/games', platform: 'Ubisoft' },
  { suffix: 'ubisoft connect/games', platform: 'Ubisoft' },
  { suffix: 'ea games', platform: 'EA' },
  { suffix: 'origin games', platform: 'EA' },
  { suffix: 'battle.net/games', platform: 'Battle.net' },
  { suffix: 'xboxgames', platform: 'Xbox' },
  { suffix: 'gog galaxy/games', platform: 'GOG' },
  { suffix: 'gog games', platform: 'GOG' },
  { suffix: 'rockstar games', platform: 'Rockstar Games' },
  { suffix: 'hoyoplay/games', platform: 'HoYoPlay' },
  { suffix: 'amazon games/library', platform: 'Amazon Games' },
  { suffix: 'battlestate games', platform: 'Battlestate Games' },
  { suffix: 'itch/apps', platform: 'itch.io' },
  { suffix: 'curseforge/minecraft/instances', platform: 'CurseForge' },
  { suffix: 'games/heroic', platform: 'Heroic' },
  { suffix: 'games', platform: null },
  { suffix: 'jeux', platform: null }
]

/** Libraries by the last folder of their path, most precise first: one lookup rules out almost every folder. */
const BY_LAST_NAME = new Map<string, Library[]>()
for (const library of [...LIBRARIES].sort((a, b) => b.suffix.length - a.suffix.length)) {
  const last = library.suffix.slice(library.suffix.lastIndexOf('/') + 1)
  BY_LAST_NAME.set(last, [...(BY_LAST_NAME.get(last) ?? []), library])
}

/** The library a folder is, if any. `normalized`: lower case path with '/' separators. */
export function gameLibraryAt(normalized: string): Library | undefined {
  return BY_LAST_NAME.get(normalized.slice(normalized.lastIndexOf('/') + 1))?.find((l) => normalized.endsWith(`/${l.suffix}`))
}

/** Folders of a platform: opened to list the games one by one, and whatever else is inside belongs to games. */
const PLATFORM_FOLDERS = new Set([
  'steam', 'steamlibrary', 'steamapps', 'epic games', 'riot games', 'ubisoft', 'ubisoft game launcher', 'ubisoft connect',
  'ea games', 'origin games', 'battle.net', 'xboxgames', 'gog galaxy', 'gog games', 'rockstar games', 'hoyoplay',
  'amazon games', 'battlestate games', 'curseforge', 'heroic'
])

export function isPlatformFolder(lowerName: string): boolean {
  return PLATFORM_FOLDERS.has(lowerName)
}

/** Exact folder names of games often installed outside any library folder (Battle.net does it by default). */
const TITLES: Record<string, string[]> = {
  'Battle.net': [
    'world of warcraft', 'overwatch', 'overwatch 2', 'diablo ii resurrected', 'diablo iii', 'diablo iv', 'hearthstone', 'starcraft', 'starcraft ii',
    'warcraft iii', 'heroes of the storm', 'call of duty', 'call of duty modern warfare', 'call of duty black ops cold war', 'call of duty vanguard'
  ],
  'Riot Games': ['valorant', 'league of legends', 'legends of runeterra'],
  'Epic Games': ['fortnite'],
  HoYoPlay: ['genshin impact', 'genshin impact game', 'honkai star rail', 'star rail', 'star rail games', 'zenlesszonezero game'],
  Roblox: ['roblox'],
  Minecraft: ['.minecraft', 'minecraft launcher'],
  Wargaming: ['world_of_tanks', 'world_of_tanks_eu', 'world_of_warships', 'world_of_warships_eu'],
  'Rockstar Games': ['grand theft auto v', 'red dead redemption 2']
}
const PLATFORM_BY_TITLE = new Map(Object.entries(TITLES).flatMap(([platform, names]) => names.map((name): [string, string] => [name, platform])))

/** Platform of a well-known game, from its folder name. */
export function platformOfTitle(lowerName: string): string | undefined {
  return PLATFORM_BY_TITLE.get(lowerName)
}
