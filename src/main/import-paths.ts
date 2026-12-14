import path from 'node:path'
import type { ImportKind } from './import'
import { sanitizeFilename } from '@shared/file-names'
import { nameKey } from '@shared/link-index'
import { LINK_INSIDE, decodePath, linkDestination, markdownPath } from '@shared/markdown-link'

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
    .map((part) => sanitizeFilename(stripNotionHash(part).replace(/^\.+/, '')))
}

/**
 * The folders, within an import's destination, for a Notion page found in `exportDir`: a folder of subpages is named
 * as its page was written, so of two pages "Meeting notes", the second's "Agenda" goes in "Meeting notes 2". Named
 * from its own name, it went in the first page's folder (third audit, import 12). `written` gives each page's folders
 * and name by its path in the export without its extension; the name's leading dots are dropped, as for any folder. A
 * folder with no page is named as `importedFolders` names it, under its parent's.
 */
export function pageFolders(exportDir: string, written: ReadonlyMap<string, string[]>): string[] {
  if (exportDir === '') return []
  const page = written.get(exportDir)
  if (page) return [...page.slice(0, -1), page[page.length - 1].replace(/^\.+/, '')]
  const slash = exportDir.lastIndexOf('/')
  return [...pageFolders(exportDir.slice(0, Math.max(slash, 0)), written), ...importedFolders(exportDir.slice(slash + 1))]
}

/**
 * Whether an import's walk passes over a file or folder: one whose name starts with a dot is another app's own,
 * `.obsidian` or `.trash` (decision 342), unless it carries Notion's hash, as the page `.NET migration` and the folder
 * of its subpages do. They were passed over too, without a word (third audit, import 2). Such a folder comes in
 * without its dot, since the vault hides a folder that has one.
 */
export function isPassedOver(name: string): boolean {
  return name.startsWith('.') && stripNotionHash(name) === name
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

const FENCE_RE = /^[ \t]*(`{3,}|~{3,})(.*)$/
// A table's second line, its cells only dashes and colons; a line of dashes alone is a rule or a heading's underline.
const TABLE_RULE_RE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/
const LINK_IN_ROW_RE = /\[\[[^\]\n]*\]\]/g

/** Whether `line` closes the code fence `fence` opened: the same mark, as long or longer, and nothing after it. */
function closesFence(line: string, fence: string): boolean {
  const found = FENCE_RE.exec(line)
  return !!found && found[1][0] === fence[0] && found[1].length >= fence.length && found[2].trim() === ''
}

/**
 * The note with each `|` of a link in a table row written `\|`, as Obsidian writes it and Stone reads it (decision
 * 262). The links the import writes, `[[path|text]]`, ended the cell at their `|`, so the link broke and the row had
 * a cell too many (third audit, import 5). A table runs from a line holding `|` over its rule to the first line
 * without one; a table in fenced code is left as written.
 */
export function pipesEscapedInTables(markdown: string): string {
  const lines = markdown.split('\n')
  let fence: string | null = null
  let inTable = false
  for (const [index, line] of lines.entries()) {
    if (fence !== null) {
      if (closesFence(line, fence)) fence = null
      continue
    }
    const opened = FENCE_RE.exec(line)
    if (opened) fence = opened[1]
    if (opened || !line.includes('|')) {
      inTable = false
      continue
    }
    const next = lines[index + 1] ?? ''
    inTable ||= next.includes('|') && TABLE_RULE_RE.test(next)
    if (inTable) lines[index] = line.replace(LINK_IN_ROW_RE, (link) => link.replace(/(?<!\\)\|/g, '\\|'))
  }
  return lines.join('\n')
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

// A link that is no picture, its address read as Stone reads one.
const MARKDOWN_LINK_RE = new RegExp(String.raw`(?<!!)(\[[^\]\n]*\]\()(${LINK_INSIDE})\)`, 'g')

/**
 * An imported note's markdown links to the export's other notes, each pointed at where its note went, from the
 * vault's root as Stone writes its own; read from the note's folder, then from the export's root, as Obsidian writes a
 * path in the vault. Only `[[links]]` were relinked, so a second import's `[ideas](Ideas.md)` led to the first
 * import's note, `[setup](Q%26A%3A%20setup.md)` led nowhere once the note was written as "Q&A setup", and a page's
 * `install.html` to a file Stone does not open (third audit, import 7). `placed` is keyed as for `relinkNotePaths`.
 */
export function relinkMarkdownNotes(body: string, noteDir: string, placed: ReadonlyMap<string, string>): string {
  return body.replace(MARKDOWN_LINK_RE, (whole, opening: string, inside: string) => {
    const { href, title } = linkDestination(inside)
    const hash = href.indexOf('#')
    const address = hash < 0 ? href : href.slice(0, hash)
    const written = decodePath(address)
    if (/^[a-z][a-z0-9+.-]*:/i.test(written) || !NOTE_FILE_RE.test(written)) return whole
    const page = written.replace(NOTE_FILE_RE, '')
    const fromNote = nameKey(path.posix.join(noteDir, page))
    const put = placed.get(fromNote) ?? placed.get(nameKey(path.posix.normalize(page).replace(/^\//, '')))
    if (put === undefined) return whole
    return `${opening}${markdownPath(`${put}.md`)}${hash < 0 ? '' : href.slice(hash)}${title})`
  })
}

// Notion's markdown export links a page's `.md` file and its HTML export the page's `.html` (decision 397). Its
// address is read as Stone reads one: it had ended at the first `)`, and Notion leaves a title's brackets in it, so a
// link to "Budget (2024)" stayed pointed into the export (third audit, import 6).
const NOTION_LINK_RE = new RegExp(String.raw`\[([^\]]+)\]\((${LINK_INSIDE})\)`, 'g')
const PAGE_EXTENSION_RE = /\.(?:md|html)$/i

/**
 * A Notion page's links to the export's other pages, `[Sale](Sale%20<hash>.md)`, as `[[links]]`, each by path to
 * where its page went; `placed` gives each note's path in the vault by its path in the export, keyed as the link
 * index keys a name. By name, a link to one of the pages Notion lets share a name, "Meeting notes" or "Untitled",
 * led to whichever came first, or to the vault's own note so named (decision 349). A page the export did not hold
 * is named as before, and a web page is left alone: `https://example.org/spec.md` had become `[[spec]]`.
 */
export function notionLinks(body: string, noteDir: string, placed: ReadonlyMap<string, string>): string {
  return body.replace(NOTION_LINK_RE, (whole, label: string, inside: string) => {
    return notionPageLink(linkDestination(inside).href, label, noteDir, placed) ?? whole
  })
}

/** One link to the export's pages, by its address and its words, as `notionLinks` writes it; null for any other. */
export function notionPageLink(
  href: string,
  label: string,
  noteDir: string,
  placed: ReadonlyMap<string, string>
): string | null {
  const written = decodePath(href)
  if (/^[a-z][a-z0-9+.-]*:/i.test(written) || !PAGE_EXTENSION_RE.test(written)) return null
  const put = placed.get(nameKey(path.posix.join(noteDir, written).replace(PAGE_EXTENSION_RE, '')))
  if (put !== undefined) return `[[${put}|${label}]]`
  const name = stripNotionHash(path.posix.basename(written).replace(PAGE_EXTENSION_RE, ''))
  return label === name ? `[[${name}]]` : `[[${name}|${label}]]`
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

/** The files a folder import reads as notes, from any folder; see `isNoteFile`. */
export const NOTE_FILE_RE = /\.(md|markdown|html?)$/i
// A canvas names its notes by path, and Windows keeps these two in any folder it has shown.
const NOT_BROUGHT_RE = /\.canvas$|^(?:thumbs\.db|desktop\.ini)$/i

/**
 * The folders of the pages a browser saved with their files: `Article.html` beside `Article_files/`, as "Save page,
 * complete" writes them, by their paths in the import. What such a folder holds is the page's, not notes and
 * attachments of their own: its stylesheet and script came in as attachments, and an advert's frame as a note
 * (decision 600).
 */
export function savedPageFolders(relPaths: readonly string[]): Set<string> {
  const pages = relPaths.flatMap((relPath) => /^(.+)\.html?$/i.exec(relPath)?.[1] ?? [])
  return new Set(pages.map((page) => `${page}_files`))
}

/** Whether a file is in a saved page's folder, and so is no note. */
export function fromSavedPage(relPath: string, folders: ReadonlySet<string>): boolean {
  return [...folders].some((folder) => relPath.startsWith(`${folder}/`))
}

// What a saved page shows of its files; its scripts, styles and fonts are how a browser drew it.
const PAGE_MEDIA_RE = /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico|mp3|m4a|ogg|oga|wav|mp4|m4v|webm|mov)$/i

/** Whether a file may come in beside the notes as far as saved pages go: one of a page's, when the page shows it. */
export function keptFromSavedPage(relPath: string, folders: ReadonlySet<string>): boolean {
  return !fromSavedPage(relPath, folders) || PAGE_MEDIA_RE.test(relPath)
}

/**
 * Whether a folder import brings a file beside its notes. It brought pictures and PDFs alone, so a vault's voice
 * recordings and films, the documents a Notion page links and a Notion database's table were left behind without a
 * word (decision 356).
 */
export function isImportedFile(name: string, kind: ImportKind): boolean {
  return !isNoteFile(name, kind) && !NOT_BROUGHT_RE.test(name)
}

/**
 * Whether a folder import reads a file as a note. A `.txt` is one from Apple Notes, whose exports are plain text, and
 * a file from any other folder, as Obsidian keeps one and Stone opens it (decision 83): an Obsidian vault's `todo.txt`
 * came in as the note `todo 2.md` beside `todo.md`, its `# a shell comment` a heading, and the link to it led
 * nowhere (third audit, import 19).
 */
export function isNoteFile(name: string, kind: ImportKind): boolean {
  return NOTE_FILE_RE.test(name) || (kind === 'appleNotes' && /\.txt$/i.test(name))
}
