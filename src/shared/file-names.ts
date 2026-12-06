/**
 * What a note or folder name may hold, shared by the name box in the window
 * and by main, which writes the file (decision 119). They used to disagree:
 * the box accepted `#^[]` and 200 characters, and main dropped those
 * characters and cut the name to 120, so a note could arrive under a name no
 * one typed.
 */

export const MAX_NAME_LENGTH = 120

/** Characters no file name can hold on some system, and those a `[[link#heading^block]]` reads as its own. */
const FORBIDDEN = /[\\/:*?"<>|#^[\]]/g

/** The first character a name can't hold, or null. */
export function forbiddenCharacter(name: string): string | null {
  return name.match(new RegExp(FORBIDDEN.source))?.[0] ?? null
}

/** A name as it is written to disk. Main still cleans what it is given, since not everything comes through the box. */
export function sanitizeFilename(title: string): string {
  return (
    title
      .replace(FORBIDDEN, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_NAME_LENGTH) || 'Untitled'
  )
}
