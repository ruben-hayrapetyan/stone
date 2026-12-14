/**
 * Keep links pointing at notes that were renamed or moved.
 *
 * A rename used to fix only `[[Name]]`, and a move fixed nothing, so
 * `[[Work/Site]]`, `[text](Work/Site.md)` and `[x](../Work/Site.md)` were left
 * pointing at nothing. Each link is read the way the vault reads it before the
 * move, and written again only if the note it found has moved, or, for a
 * relative link, if the note it is written in has. A link that still finds its
 * note as written is never touched: one by name survives a move, and one by
 * title or alias survives a rename.
 */

import { closesFence, fenceOpening, type FenceOpening } from './fences'
import { nameKey } from './link-index'
import { inlineCodePattern } from './visible-text'
import { LINK_NAME, LINK_REST } from './sections'
import { decodePath, LINK_INSIDE, linkDestination } from './markdown-link'

export interface RewriteContext {
  /** The note this text belongs to: where it was before the moves, and where it is now. */
  source: { before: string; after: string }
  /** Each moved note or other file, from its old vault path to its new one; a note's with `.md`. */
  moves: ReadonlyMap<string, string>
  /** The note a name (a path or file name without `.md`, a title, an alias) found before the moves. */
  resolve: (name: string) => string | null
  /** Whether a file other than a note was at a vault path before the moves. */
  fileExists: (relPath: string) => boolean
}

/**
 * Inline code first, so links inside it are skipped; then wikilinks and embeds; then markdown links. Code spans
 * are read by the index's own rule, so a double-tick span holding a lone tick is one span here too (decision 244).
 */
// A path may hold balanced brackets, `pic%20(1).png`, as CommonMark reads it (decision 199).
const TOKEN = new RegExp(
  String.raw`${inlineCodePattern().source}|(!?)\[\[(${LINK_NAME})((?:${LINK_REST})?)\]\]|\[([^\]]*)\]\((${LINK_INSIDE})\)`,
  'g'
)
const SCHEME = /^[a-z][a-z0-9+.-]*:/i
const DOT_START = /^\.\.?\//

const folderOf = (relPath: string): string => (relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : '')
const stem = (relPath: string): string => relPath.replace(/\.md$/i, '')
const fileName = (relPath: string): string => stem(relPath.slice(relPath.lastIndexOf('/') + 1))

/** `rel` read from `folder`, or null when it climbs out of the vault. */
function joinPath(folder: string, rel: string): string | null {
  const parts = folder ? folder.split('/') : []
  for (const segment of rel.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment !== '..') parts.push(segment)
    else if (parts.pop() === undefined) return null
  }
  return parts.join('/')
}

function relativePath(folder: string, target: string): string {
  const from = folder ? folder.split('/') : []
  const to = target.split('/')
  let common = 0
  while (common < from.length && common < to.length - 1 && from[common] === to[common]) common++
  return [...Array<string>(from.length - common).fill('..'), ...to.slice(common)].join('/')
}

/**
 * Spaces and brackets would end a markdown link early, and the path is read unescaped, so a `%` or a `#` in a name, as
 * in a pasted `Invoice #42.pdf`, is escaped too: written bare it started an escape or a heading (decision 441).
 */
const encodePath = (relPath: string): string =>
  relPath.replace(/[%#]/g, encodeURIComponent).replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29')

/**
 * The new name for a link by name alone to a file other than a note that was renamed, or null to leave it. A name is
 * found anywhere, so a move leaves it, but a rename changed it: `[[Main.canvas]]` led nowhere once the board was
 * `Plan.canvas` (decision 579). A name two moved files had is left, as it cannot say which it meant.
 */
function renamedByName(written: string, ctx: RewriteContext): string | null {
  const key = nameKey(written)
  const had = [...ctx.moves].filter(([before]) => !/\.md$/i.test(before) && nameKey(fileName(before)) === key)
  if (had.length !== 1) return null
  const [before, after] = had[0]
  return fileName(after) === fileName(before) ? null : fileName(after)
}

/**
 * The new path for a link to a moved file other than a note, a picture or a PDF, or null to leave it. Such a file is
 * found by its path from the vault's root, `Pics/cat.png` or `/Pics/cat.png`, and by its name alone anywhere, so a
 * path needs rewriting, and a name only when the file was renamed (decisions 441 and 579).
 */
function movedFile(written: string, ctx: RewriteContext): string | null {
  if (!written.includes('/')) return renamedByName(written, ctx)
  const root = written.startsWith('/') ? '/' : ''
  const after = ctx.moves.get(written.slice(root.length))
  return after === undefined ? null : root + after
}

/**
 * The new path for a markdown link to a file other than a note, or null to leave it. Its path is read as the editor
 * shows the file, from the note's folder first and from the root after (decision 484), and is written again from the
 * note's folder when it was found there and the file or the note has moved: renaming `Attachments` left
 * `../Attachments/pic.png` showing nothing, and a moved note's `../../Attachments/pic.png` climbed out of the vault
 * (third audit, files-search 3). A name alone is found anywhere (decision 370) and is left.
 */
function rewriteFilePath(written: string, ctx: RewriteContext): string | null {
  if (!written.includes('/')) return null
  const beside = written.startsWith('/') ? null : joinPath(folderOf(ctx.source.before), written)
  if (beside === null || !ctx.fileExists(beside)) return movedFile(written, ctx)
  const after = ctx.moves.get(beside) ?? beside
  if (after === beside && ctx.source.after === ctx.source.before) return null
  const next = relativePath(folderOf(ctx.source.after), after)
  if (next === written.replace(/^\.\//, '')) return null
  return written.startsWith('./') && !next.startsWith('../') ? `./${next}` : next
}

function rewriteWikilink(name: string, ctx: RewriteContext): string | null {
  const written = name.trim()
  const before = ctx.resolve(stem(written))
  if (!before) return movedFile(written, ctx)
  const after = ctx.moves.get(before)
  if (!after) return null
  const extension = /\.md$/i.test(written) ? written.slice(-3) : ''
  if (written.includes('/')) return stem(after) + extension
  // Compared as the index compares names, in one case and one Unicode form (decision 282).
  const byFileName = nameKey(stem(written)) === nameKey(fileName(before))
  return byFileName && fileName(after) !== fileName(before) ? fileName(after) + extension : null
}

/** The new path text for a markdown link to a note, or null to leave it as written. */
function rewriteMarkdownPath(written: string, ctx: RewriteContext): string | null {
  const relative = joinPath(folderOf(ctx.source.before), written)
  const hitRelative = relative === null ? null : ctx.resolve(stem(relative))
  const isRelative = relative !== null && hitRelative !== null && nameKey(hitRelative) === nameKey(relative)
  if (!isRelative && DOT_START.test(written)) return null

  const before = isRelative ? hitRelative : ctx.resolve(stem(written))
  if (!before) return null
  const after = ctx.moves.get(before) ?? before
  const sourceMoved = ctx.source.after !== ctx.source.before

  if (isRelative) {
    if (after === before && !sourceMoved) return null
    const next = relativePath(folderOf(ctx.source.after), after)
    return written.startsWith('./') && !next.startsWith('../') ? `./${next}` : next
  }
  if (after === before) return null
  if (written.includes('/')) return after
  if (fileName(after) === fileName(before)) return null
  return `${fileName(after)}${written.slice(-3)}`
}

function rewriteMarkdownLink(label: string, inside: string, ctx: RewriteContext): string | null {
  const { href: target, angled, title } = linkDestination(inside)
  if (SCHEME.test(target)) return null
  const anchorAt = target.indexOf('#')
  const rawPath = anchorAt === -1 ? target : target.slice(0, anchorAt)
  const toNote = /\.md$/i.test(rawPath)
  if (toNote && target.startsWith('/')) return null
  const written = decodePath(rawPath)
  const next = toNote ? rewriteMarkdownPath(written, ctx) : rewriteFilePath(written, ctx)
  if (next === null) return null
  const fragment = anchorAt === -1 ? '' : target.slice(anchorAt)
  // In angle brackets a space needs no escape, and only the brackets themselves would end the path.
  const destination = angled
    ? `<${next.replace(/[<>%#]/g, encodeURIComponent)}${fragment}>`
    : `${encodePath(next)}${fragment}`
  return `[${label}](${destination}${title})`
}

function rewriteLine(line: string, ctx: RewriteContext): string {
  return line.replace(TOKEN, (whole, code, bang, name, rest, label, inside) => {
    if (code !== undefined) return whole
    if (name !== undefined) {
      const next = rewriteWikilink(name, ctx)
      return next === null ? whole : `${bang}[[${next}${rest}]]`
    }
    return rewriteMarkdownLink(label, inside, ctx) ?? whole
  })
}

export function rewriteLinks(content: string, ctx: RewriteContext): string {
  let fence: FenceOpening | null = null
  return content
    .split('\n')
    .map((line) => {
      if (fence) {
        if (closesFence(line, fence)) fence = null
        return line
      }
      fence = fenceOpening(line)
      return fence ? line : rewriteLine(line, ctx)
    })
    .join('\n')
}
