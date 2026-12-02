/** Recognises common programs by name/command so the UI can explain what they do. Order matters. */
const CATALOG: [key: string, pattern: RegExp][] = [
  ['onedrive', /onedrive/i],
  ['teams', /msteams|ms-teams|\bteams\b/i],
  ['spotify', /spotify/i],
  ['discord', /discord|update\.exe.*discord/i],
  ['steam', /steam/i],
  ['epic', /epicgames|epic games/i],
  ['battlenet', /battle\.net|blizzard/i],
  ['ubisoft', /ubisoft|uplay/i],
  ['ea', /\bea ?(app|desktop|origin)|origin\.exe|eadesktop/i],
  ['adobe', /adobe|acrobat|creative cloud|ccxprocess/i],
  ['dropbox', /dropbox/i],
  ['googleupdate', /googleupdate|google update/i],
  ['chrome', /chrome/i],
  ['edge', /msedge|microsoft edge/i],
  ['zoom', /zoom/i],
  ['slack', /slack/i],
  ['skype', /skype/i],
  ['nvidia', /nvidia|nvcontainer|nvbackend/i],
  ['amd', /\bamd\b|radeon|rtss/i],
  ['realtek', /realtek|rthdvcpl|rtkaud/i],
  ['logitech', /logi|lghub/i],
  ['razer', /razer/i],
  ['corsair', /corsair|icue/i],
  ['itunes', /itunes|ipodservice|applemobile/i],
  ['java', /jusched|java/i],
  ['office', /officeclicktorun|msoia|office/i],
  ['cortana', /cortana/i],
  ['phonelink', /phone ?link|yourphone/i],
  ['antivirus', /defender|securityhealth|mcafee|norton|avast|avg|kaspersky|bitdefender/i]
]

export function recogniseProgram(name: string, command: string): string | null {
  const text = `${name} ${command}`
  for (const [key, pattern] of CATALOG) if (pattern.test(text)) return key
  return null
}

export const KNOWN_KEYS: string[] = CATALOG.map(([k]) => k)
