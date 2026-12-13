import path from 'node:path'
import { sanitizeFilename } from '@shared/file-names'
import { nameKey } from '@shared/link-index'
import { decodePath } from '@shared/markdown-link'

// Notion appends a 32-character hash to every file and folder name of an export.
const NOTION_HASH_RE = /\s+[0-9a-f]{32}(?=$|\.)/i

/** A name from an export without the hash Notion appends to it. */
export function stripNotionHash(name: string): string {
  return name.replace(NOTION_HASH_RE, '')
}

/**
 * The folders, within an import's destination, for a note found in `exportDir`, its folder within the export with
 * `/` between folders: the export's own, each without Notion's hash and what no name may hold. Every note had gone
 * into the destination itself, so `Projects/Website.md` and `Archive/Website.md` came in as `Website` and
 * `Website 2` (decision 342).
 */
export function importedFolders(exportDir: string): string[] {
  return exportDir
    .split('/')
    .filter((part) => part !== '' && part !== '.')
    .map((part) => sanitizeFilename(stripNotionHash(part)))
}

const WIKILINK_RE = /(!?)\[\[([^\]|#^\n]+)([#^|][^\]\n]*)?\]\]/g

/**
 * An imported note's `[[links]]` by path, from the export's root, led to where those notes went; `placed` gives
 * each note's path in the vault by its path in the export, keyed as the link index keys a name. Obsidian links by
 * path when two notes share a name, and imported into a folder, `[[Projects/Website]]` named a path its note no
 * longer had and found the vault's own note there (decision 346). A link without text of its own reads as it did.
 */
export function relinkNotePaths(body: string, placed: ReadonlyMap<string, string>): string {
  const byName = placesByName(placed)
  return body.replace(WIKILINK_RE, (whole, bang: string, target: string, rest: string | undefined) => {
    const key = nameKey(target.replace(/\.md$/i, ''))
    const byPath = target.includes('/')
    // A link by name leads to the imported note of that name where the import wrote it under another, such as
    // "Ideas 2" beside the vault's own "Ideas"; it led to the vault's own note (decision 498).
    const put = byPath ? placed.get(key) : byName.get(key)
    if (!put || nameKey(byPath ? put : lastPart(put)) === key) return whole
    const text = bang || rest?.includes('|') ? '' : `|${target}${rest ?? ''}`
    return `${bang}[[${put}${rest ?? ''}${text}]]`
  })
}

const lastPart = (relPath: string): string => relPath.slice(relPath.lastIndexOf('/') + 1)

const byNameOf = new WeakMap<ReadonlyMap<string, string>, Map<string, string | null>>()

/** Each imported note's place by its name alone, null for a name two notes of the export share; worked out once. */
function placesByName(placed: ReadonlyMap<string, string>): Map<string, string | null> {
  let byName = byNameOf.get(placed)
  if (byName) return byName
  byName = new Map()
  for (const [exportPath, put] of placed) {
    const name = lastPart(exportPath)
    byName.set(name, byName.has(name) ? null : put)
  }
  byNameOf.set(placed, byName)
  return byName
}

// Notion's markdown export links a page's `.md` file and its HTML export the page's `.html` (decision 397).
const NOTION_LINK_RE = /\[([^\]]+)\]\(([^)]+\.(?:md|html))\)/g
const PAGE_EXTENSION_RE = /\.(?:md|html)$/i

/**
 * A Notion page's links to the export's other pages, `[Sale](Sale%20<hash>.md)`, as `[[links]]`, each by path to
 * where its page went; `placed` gives each note's path in the vault by its path in the export, keyed as the link
 * index keys a name. By name, a link to one of the pages Notion lets share a name, "Meeting notes" or "Untitled",
 * led to whichever came first, or to the vault's own note so named (decision 349). A page the export did not hold
 * is named as before, and a web page is left alone: `https://example.org/spec.md` had become `[[spec]]`.
 */
export function notionLinks(body: string, noteDir: string, placed: ReadonlyMap<string, string>): string {
  return body.replace(NOTION_LINK_RE, (whole, label: string, href: string) => {
    const written = decodePath(href)
    if (/^[a-z][a-z0-9+.-]*:/i.test(written)) return whole
    const put = placed.get(nameKey(path.posix.join(noteDir, written).replace(PAGE_EXTENSION_RE, '')))
    if (put !== undefined) return `[[${put}|${label}]]`
    const name = stripNotionHash(path.posix.basename(written).replace(PAGE_EXTENSION_RE, ''))
    return label === name ? `[[${name}]]` : `[[${name}|${label}]]`
  })
}

/**
 * The name each note is written under in one folder, from the names it would have: its own, or its own and ` 2`,
 * ` 3` and on where `taken`, the folder's notes, or a note before it has it, as `uniquePath` names a file. Names
 * that differ in case alone are the same name, as a Mac's disk reads them. The links between imported notes were
 * planned to the names alone, so a note written as "Ideas 2" had its links lead to the folder's own "Ideas"
 * (decision 417).
 */
export function freeNames(bases: string[], taken: string[]): string[] {
  const used = new Set(taken.map((name) => name.toLowerCase()))
  return bases.map((base) => {
    let name = base
    for (let next = 2; used.has(name.toLowerCase()); next++) name = `${base} ${next}`
    used.add(name.toLowerCase())
    return name
  })
}

/** The files a folder import reads as notes. */
export const NOTE_FILE_RE = /\.(md|markdown|txt|html?)$/i
// A canvas names its notes by path, and Windows keeps these two in any folder it has shown.
const NOT_BROUGHT_RE = /\.canvas$|^(?:thumbs\.db|desktop\.ini)$/i

/**
 * Whether a folder import brings a file beside its notes. It brought pictures and PDFs alone, so a vault's voice
 * recordings and films, the documents a Notion page links and a Notion database's table were left behind without a
 * word (decision 356).
 */
export function isImportedFile(name: string): boolean {
  return !NOTE_FILE_RE.test(name) && !NOT_BROUGHT_RE.test(name)
}
