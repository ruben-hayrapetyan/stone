import matter from 'gray-matter'
import path from 'node:path'
import type { BlockAnchor, Heading, NoteMeta, Task } from '@shared/types'
import { parseTaskLine } from '@shared/task-syntax'
import { noteExcerpt } from '@shared/note-excerpt'
import { countWords } from '@shared/word-count'
import { headingWords } from '@shared/without-formatting'
import { noteStem } from '@shared/file-names'
import { frontmatterTags, TAG_NAME } from '@shared/note-tags'
import { blankHtmlComments, visibleText, withoutAsides } from '@shared/visible-text'
import { setextAsAtx } from '@shared/setext'
import { closesFence, fenceOpening, type FenceOpening } from '@shared/fences'
import { headingText, LINK_NAME } from '@shared/sections'
import { decodePath, LINK_INSIDE, linkDestination } from '@shared/markdown-link'

/**
 * A leading `!` makes the link an embed rather than a reference. Both are
 * captured by the same expression so the two can never drift apart.
 */
const WIKILINK_RE = new RegExp(String.raw`(!)?\[\[(${LINK_NAME})(?:[#^][^\]|]+)?(?:\\?\|[^\]]+)?\]\]`, 'g')
/** A frontmatter block, opened and closed, whether or not its YAML parses. */
const UNPARSED_BLOCK = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/
// A `#heading` after the path still links to the note.
// A path may hold balanced brackets, `pic%20(1).png`, as CommonMark reads it (decision 199).
const MD_LINK_RE = new RegExp(String.raw`\[[^\]]*\]\((${LINK_INSIDE})\)`, 'g')
const INLINE_TAG_RE = new RegExp(String.raw`(?:^|\s)#(${TAG_NAME})`, 'gu')
/** A heading has words; a `# ` alone is listed nowhere and names nothing (decision 246). */
const HEADING_RE = /^ {0,3}(#{1,6})\s+(.*\S)\s*$/
/** A trailing `^id` marks the line as a linkable block. */
const BLOCK_ID_RE = /\s\^([A-Za-z0-9-]+)\s*$/
const DAILY_NAME_RE = /(\d{4}-\d{2}-\d{2})/
/** `%%` alone on a line, opening or closing a comment block. */
const COMMENT_FENCE_RE = /^\s*%%\s*$/

export interface ParsedNote {
  meta: NoteMeta
  tasks: Task[]
  content: string
}

/** js-yaml's own words and line; its line counts from the line after the opening `---`. */
function yamlFault(error: unknown): { message: string; line: number } {
  const fault = error as { reason?: string; message?: string; mark?: { line?: number } }
  const line = typeof fault.mark?.line === 'number' ? fault.mark.line + 1 : -1
  return { message: fault.reason ?? String(fault.message ?? error).split('\n')[0], line }
}

function asStringArray(value: unknown): string[] {
  // An entry left empty is null, and turned to text it was the alias "null" (decision 329).
  if (Array.isArray(value)) {
    return value
      .filter((entry) => entry != null)
      .map((entry) => String(entry).trim())
      .filter(Boolean)
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((s) => s.trim().replace(/^#/, ''))
      .filter(Boolean)
  }
  return []
}

/**
 * Page icons are not only emoji: a chapter number or a monogram is a valid
 * icon. Stone quotes them on write, but a hand-edited `icon: 7` reaches YAML
 * as a number, and dropping it would silently erase the icon on save.
 */
function resolveIcon(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

/** Frontmatter `date:` wins; otherwise a `YYYY-MM-DD` in the filename. */
function resolveDate(frontmatter: Record<string, unknown>, relPath: string): string | null {
  const fm = frontmatter.date ?? frontmatter.day
  if (fm instanceof Date) {
    const y = fm.getUTCFullYear()
    const m = String(fm.getUTCMonth() + 1).padStart(2, '0')
    const d = String(fm.getUTCDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  if (typeof fm === 'string' && DAILY_NAME_RE.test(fm)) return DAILY_NAME_RE.exec(fm)![1]

  const base = noteStem(path.basename(relPath))
  const inName = DAILY_NAME_RE.exec(base)
  return inName ? inName[1] : null
}

/**
 * The first top heading the index lists, so one inside a code block or a comment never names the note. Reading
 * every line had made a shell comment in a code block at the top the note's title (decision 246).
 */
/** The first top heading's words as the note shows them (decision 259), or the file's name. */
function firstHeadingOrName(headings: readonly Heading[], relPath: string): string {
  const first = headings.find((heading) => heading.level === 1)
  return (first && headingWords(first.text)) || noteStem(path.basename(relPath))
}

/**
 * Parse raw file contents into everything the index needs.
 * Fenced code blocks are skipped so `# comments` and `- [ ]` inside snippets
 * do not become headings and tasks.
 */
export function parseNote(
  relPath: string,
  absPath: string,
  raw: string,
  stat: { mtimeMs: number; birthtimeMs: number; size: number }
): ParsedNote {
  let frontmatter: Record<string, unknown> = {}
  let body = raw
  let frontmatterError: NoteMeta['frontmatterError'] = null
  try {
    // Any options turn gray-matter's cache off. It keeps a file before parsing
    // it, so broken YAML read a second time came back as no frontmatter at all.
    const parsed = matter(raw, {})
    frontmatter = (parsed.data ?? {}) as Record<string, unknown>
    body = parsed.content
  } catch (error) {
    // Malformed YAML: keep the note, and where it broke for the Problems panel. The block's lines are still
    // not the note's text: read as body, a `# comment` in it became the title and `#3` a tag (decision 201).
    frontmatterError = yamlFault(error)
    body = raw.replace(UNPARSED_BLOCK, '')
  }

  // gray-matter strips the frontmatter block, which shifts line numbers.
  // Recover the offset so task line numbers point at the real file lines.
  const frontmatterLines =
    body === raw ? 0 : raw.slice(0, raw.length - body.length).split('\n').length - 1

  const lines = body.split('\n')
  // An HTML comment is an aside: what is in one does not count (decision 486).
  const shownLines = blankHtmlComments(lines)
  // A setext heading is read as a `#` one on the line its words start (decision 490).
  const headingLines = setextAsAtx(shownLines)
  const tasks: Task[] = []
  const headings: Heading[] = []
  const blocks: BlockAnchor[] = []
  const links = new Set<string>()
  const embeds = new Set<string>()
  const tags = new Set<string>(frontmatterTags(frontmatter.tags))
  const today = new Date()
  let fence: FenceOpening | null = null
  let inComment = false

  for (let i = 0; i < lines.length; i++) {
    const source = lines[i]

    // A fence closes on its own mark, so a fenced example inside a longer fence stays code (decision 238).
    if (fence) {
      if (closesFence(source, fence)) fence = null
      continue
    }
    fence = fenceOpening(source)
    if (fence) continue

    /*
     * `%%` … `%%` is commented out, and commenting a line out has to mean it
     * stops counting. A task inside one that still turned up in the Tasks view
     * and on the calendar would make the comment syntax useless for the thing
     * people reach for it first: parking something without deleting it.
     */
    if (COMMENT_FENCE_RE.test(source)) {
      inComment = !inComment
      continue
    }
    if (inComment) continue

    const line = withoutAsides(shownLines[i])
    // Links and tags inside inline code are code, as the note shows them (decision 216).
    const visible = visibleText(shownLines[i])
    const absLine = i + frontmatterLines

    // Links and tags are collected from task lines too — a task that links to a
    // project note should still show up in that note's backlinks.
    WIKILINK_RE.lastIndex = 0
    let wl: RegExpExecArray | null
    while ((wl = WIKILINK_RE.exec(visible)) !== null) {
      const target = wl[2].trim()
      if (wl[1]) embeds.add(target)
      else links.add(target)
    }

    MD_LINK_RE.lastIndex = 0
    let ml: RegExpExecArray | null
    while ((ml = MD_LINK_RE.exec(visible)) !== null) {
      // A stray `%` is taken as written (decision 483); decoding it threw here, and the whole note left the index
      // (decision 264).
      const target = linkDestination(ml[1]).href.split('#')[0]
      const linked = /\.md$/i.test(target) ? decodePath(target) : null
      if (linked !== null) links.add(noteStem(linked))
    }

    const block = BLOCK_ID_RE.exec(line)
    if (block) {
      blocks.push({
        id: block[1],
        line: absLine,
        text: line.slice(0, block.index).trim()
      })
    }

    const task = parseTaskLine(line, relPath, absLine, today)
    if (task) {
      // Its line as written, asides and comments kept, so ticking it finds the line again (decisions 466 and 487).
      tasks.push({ ...task, raw: source })
    } else {
      const h = HEADING_RE.exec(withoutAsides(headingLines[i]))
      const text = h ? headingText(h[2]) : ''
      if (h && text) headings.push({ level: h[1].length, text, line: absLine })
    }

    INLINE_TAG_RE.lastIndex = 0
    let tm: RegExpExecArray | null
    while ((tm = INLINE_TAG_RE.exec(visible)) !== null) tags.add(tm[1])
  }

  const title =
    (typeof frontmatter.title === 'string' && frontmatter.title.trim()) ||
    firstHeadingOrName(headings, relPath)

  const meta: NoteMeta = {
    path: absPath,
    relPath,
    title,
    mtime: stat.mtimeMs,
    ctime: stat.birthtimeMs,
    size: stat.size,
    frontmatter,
    frontmatterError,
    tags: [...tags],
    links: [...links],
    embeds: [...embeds],
    headings,
    blocks,
    aliases: asStringArray(frontmatter.aliases ?? frontmatter.alias),
    // A cancelled task is left out of the whole, so a note whose other tasks are done reads all done (decision 492).
    taskCount: tasks.filter((t) => t.status !== 'cancelled').length,
    doneCount: tasks.filter((t) => t.status === 'done').length,
    // As the vault counts its open tasks: every task not done had made a cancelled one open too (decision 428).
    openCount: tasks.filter((t) => t.status === 'todo' || t.status === 'doing').length,
    // The whole note: the body has lost its frontmatter, and a rule that opens it read as more (decision 261).
    excerpt: noteExcerpt(raw, relPath),
    date: resolveDate(frontmatter, relPath),
    icon: resolveIcon(frontmatter.icon),
    cover: typeof frontmatter.cover === 'string' ? frontmatter.cover.trim() || null : null,
    words: countWords(raw)
  }

  return { meta, tasks, content: raw }
}

