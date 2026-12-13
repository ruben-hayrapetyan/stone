/**
 * Where following a markdown link `[text](href)` goes (decision 194). It is read
 * as renames rewrite it (`link-rewrite.ts`): a note beside the one linking
 * first, then a path from the vault root or a name, as a wikilink is read. A
 * path that starts with a dot means beside the note, even before that note
 * exists, so following it makes the note there.
 */

export type LinkGoal = { kind: 'web'; url: string } | { kind: 'note'; target: string } | { kind: 'file'; path: string }

/**
 * Whether a name ends in a file's extension. Digits alone after the last dot are part of a name, `Release 1.2` or
 * `Meeting 2026.01.15`, not an extension (decision 229).
 */
export const hasExtension = (name: string): boolean => /\.[a-z0-9]{0,4}[a-z][a-z0-9]{0,4}$/i.test(name)

const SCHEME = /^[a-z][a-z0-9+.-]*:/i
const DOT_START = /^\.\.?\//

export const folderOf = (relPath: string): string =>
  relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : ''
const stem = (relPath: string): string => relPath.replace(/\.md$/i, '')

/** `rel` read from `folder`, or null when it climbs out of the vault. */
export function joinPath(folder: string, rel: string): string | null {
  const parts = folder ? folder.split('/') : []
  for (const segment of rel.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment !== '..') parts.push(segment)
    else if (parts.pop() === undefined) return null
  }
  return parts.join('/')
}

/**
 * A link's path, unescaped as a browser reads an address: each whole escape read, and a `%` that starts none, as in
 * `50%off.md`, taken as written. Such a link went nowhere, and backlinks and renaming passed it by (decision 483).
 */
export function decodePath(raw: string): string {
  return raw.replace(/(?:%[0-9a-f]{2})+/gi, decodeEscapes)
}

/** A run of escapes, each letter read whole; an escape that begins no letter of UTF-8 is kept as written. */
function decodeEscapes(run: string): string {
  let read = ''
  for (let at = 0; at < run.length; ) {
    let taken = 0
    // A letter of UTF-8 is one to four bytes, so the longest that reads is the letter.
    for (let bytes = 4; bytes >= 1 && taken === 0; bytes--) {
      try {
        read += decodeURIComponent(run.slice(at, at + bytes * 3))
        taken = bytes * 3
      } catch {
        // Not a whole letter at this length.
      }
    }
    if (taken === 0) {
      read += run.slice(at, at + 3)
      taken = 3
    }
    at += taken
  }
  return read
}

/** `isNote` says whether a vault path, with its `.md`, is a note. Null for a link that goes nowhere. */
export function markdownLinkGoal(href: string, fromRelPath: string, isNote: (relPath: string) => boolean): LinkGoal | null {
  const written = href.trim().replace(/^<(.*)>$/, '$1')
  if (SCHEME.test(written)) return { kind: 'web', url: written }

  const anchorAt = written.indexOf('#')
  const rawPath = anchorAt === -1 ? written : written.slice(0, anchorAt)
  // The heading unescaped too, as Obsidian writes it, `#Meeting%20with%20John`; as written it named no heading, and
  // the note opened at its top (decision 311).
  const fragment = anchorAt === -1 ? '' : `#${decodePath(written.slice(anchorAt + 1))}`
  if (rawPath === '') return fragment ? { kind: 'note', target: stem(fromRelPath) + fragment } : null
  if (!/\.md$/i.test(rawPath)) {
    // A file that is not a note opens as its card does, its path read as an embed's is (decision 371).
    const file = hasExtension(rawPath) ? decodePath(rawPath) : null
    return file === null ? null : { kind: 'file', path: file }
  }

  const path = decodePath(rawPath)
  const beside = path.startsWith('/') ? null : joinPath(folderOf(fromRelPath), path)
  if (beside !== null && (isNote(beside) || DOT_START.test(path))) return { kind: 'note', target: stem(beside) + fragment }
  if (DOT_START.test(path)) return null
  return { kind: 'note', target: stem(path.replace(/^\/+/, '')) + fragment }
}

/**
 * A vault file as a markdown link's destination, from the vault root. Each part is encoded as in an address, and
 * the brackets too, which an address may hold but which end a link early: `Screenshot (2).png` showed as missing
 * (decision 198).
 */
export function markdownPath(relPath: string): string {
  const encodePart = (part: string): string => encodeURIComponent(part).replace(/\(/g, '%28').replace(/\)/g, '%29')
  return `/${relPath.split('/').map(encodePart).join('/')}`
}

/**
 * A markdown link to a library document, outside the vault. The path is escaped as in `markdownPath`: written as it
 * stood, a space ended the link's address and the note showed text, not a link (decision 267).
 */
export function fileLink(name: string, absPath: string): string {
  return `[${name}](file://${markdownPath(absPath.replace(/^\/+/, ''))})`
}

/** The path a `file://` link opens. A `%` that starts no escape is taken as written, as links copied before were. */
export function filePathOf(url: string): string {
  const written = url.slice('file://'.length)
  return decodePath(written)
}

/**
 * What a markdown link holds between its brackets, as CommonMark writes it: a destination, in angle brackets where a
 * space needs no escape or bare with balanced brackets (decision 199), then an optional title. The bare form alone
 * was read, so a link VS Code wrote for a path with spaces, `[plan](<My Plan.md>)`, or one with a title, was no
 * backlink and a rename left it on the old name, though following it worked (decision 291).
 */
export const LINK_INSIDE = String.raw`(?:<[^<>\n]*>|(?:[^()\s]|\([^()\s]*\))+)(?:\s+(?:"[^"]*"|'[^']*'))?`

/** What `LINK_INSIDE` matched, read: the destination without its angle brackets, whether it had them, and the title as written. */
export function linkDestination(inside: string): { href: string; angled: boolean; title: string } {
  const angled = /^<([^<>\n]*)>/.exec(inside)
  if (angled) return { href: angled[1], angled: true, title: inside.slice(angled[0].length) }
  const end = inside.search(/\s/)
  return end === -1 ? { href: inside, angled: false, title: '' } : { href: inside.slice(0, end), angled: false, title: inside.slice(end) }
}

/**
 * The path a link or a picture addresses, as the bare form writes it: in angle brackets a space is written as is,
 * and a page or a picture took it so, apart from the same path written with `%20` (decision 292).
 */
export function linkAddress(inside: string): string {
  const { href, angled } = linkDestination(inside)
  return angled ? href.replace(/ /g, '%20') : href
}
