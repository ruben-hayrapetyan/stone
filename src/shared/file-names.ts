/**
 * What a note or folder name may hold, shared by the name box in the window
 * and by main, which writes the file (decision 119). They used to disagree:
 * the box accepted `#^[]` and 200 characters, and main dropped those
 * characters and cut the name to 120, so a note could arrive under a name no
 * one typed.
 */

export const MAX_NAME_LENGTH = 120

/**
 * The most bytes a name may take. A disk holds 255 bytes a name, not 255 characters, and a Chinese or Hindi character
 * takes three, so on Linux 120 of them could not be written (decision 281); a conflict copy adds some 35 to a name.
 */
export const MAX_NAME_BYTES = 200

/** The bytes a name takes on disk. */
export function nameBytes(name: string): number {
  return new TextEncoder().encode(name).length
}

/** Characters no file name can hold on some system, and those a `[[link#heading^block]]` reads as its own. */
const FORBIDDEN = /[\\/:*?"<>|#^[\]]/g

/** The first character a name can't hold, or null. */
export function forbiddenCharacter(name: string): string | null {
  return name.match(new RegExp(FORBIDDEN.source))?.[0] ?? null
}

/**
 * A name as it is written to disk. Main still cleans what it is given, since not everything comes through the box.
 * What a name can't hold, between two characters, is a hyphen, so a clip of `AC/DC – Wikipedia` is `AC-DC – Wikipedia`
 * and not `ACDC` (decision 601); beside a space or at an end it goes.
 */
export function sanitizeFilename(title: string): string {
  const cleaned = title.replace(new RegExp(`${FORBIDDEN.source}+`, 'g'), (run: string, at: number) => {
    const between = /\S/.test(title[at - 1] ?? ' ') && /\S/.test(title[at + run.length] ?? ' ')
    return between ? '-' : ''
  })
  return fitted(cleaned.replace(/\s+/g, ' ').trim()) || 'Untitled'
}

/** The name cut to its most characters and bytes, between characters: a cut inside an emoji left half of it. */
function fitted(name: string): string {
  let kept = ''
  let bytes = 0
  for (const char of name) {
    bytes += nameBytes(char)
    if (kept.length + char.length > MAX_NAME_LENGTH || bytes > MAX_NAME_BYTES) break
    kept += char
  }
  return kept
}

/**
 * A note's name or path without its extension, in whatever case that is written: `README.MD`, as many repositories
 * have it, is a note named README, as the vault lists it and the index finds it. Taking off `.md` in lower case
 * alone titled it "README.MD", left the links to it behind when it was renamed, and restored it from the trash as
 * `README.MD.md` (decision 293).
 */
export function noteStem(name: string): string {
  return name.replace(/\.md$/i, '')
}

/**
 * A folder as a setting names it, each part trimmed and no part empty or `.`: saved as typed, ` Inbox ` with a pasted
 * space made a folder of that name beside Inbox, and every new note went there (decision 446).
 */
export function folderSetting(text: string): string {
  return text
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part !== '' && part !== '.')
    .join('/')
}
