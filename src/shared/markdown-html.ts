/**
 * Markdown to HTML, for print and for exported HTML.
 *
 * This lives in `@shared` because two places need it and they must not drift:
 * `main`'s HTML export, which writes the string straight to disk, and the print
 * window, which takes the same string and upgrades the pieces that need a real
 * browser — math, diagrams, syntax highlighting.
 *
 * It is deliberately a subset, not a CommonMark implementation. The editor
 * parses markdown with Lezer and never rewrites the document; a second full
 * parser here would be a second thing to keep in step. What it does cover is
 * everything the editor draws a widget for, because anything it drops is
 * something the user can see on screen and cannot find in the PDF.
 *
 * The pattern for the browser-dependent parts is the same throughout: emit
 * semantic markup carrying the source in a `data-` attribute, with a readable
 * fallback inside it. A consumer that can do better replaces the contents; one
 * that cannot still prints something honest.
 */

import { alignmentsOf, splitRow, TABLE_RULE_RE, type CellAlign } from './table-model'

import { assetPlace, isExternalUrl, parseEmbed, type AssetPlace, type EmbedSpec } from './attachments'
import { headingText, sectionLabel, sliceSection, splitTarget } from './sections'
import { folderOf, LINK_INSIDE, linkAddress } from './markdown-link'
import { safeColour } from './text-colour'
import { vizKind } from './viz-langs'
import { fenceInfo } from './code-langs'
import { bareAddress, isAngleAddress } from './autolink'
import {
  codeSpanText,
  frontmatterBlock,
  inlineCodePattern,
  putEscapesBack,
  setEscapesAside,
  withoutAsides,
  withoutHtmlComments
} from './visible-text'
import { setextAsAtx } from './setext'
import { ownEntry } from './own-entry'
import { inlineMathPattern } from './inline-math'
import { closesFence, fenceOpening, type FenceOpening } from './fences'
import { escapeHtml } from './escape-html'
import { outputsMatched, type BlockOutput } from './output-html'

export interface Heading {
  level: number
  text: string
  id: string
}

export interface MarkdownOptions {
  /**
   * Turns a vault-relative asset path into something the consumer can load.
   * Left alone when absent, which is what the HTML export wants.
   */
  /** Where the file is looked for: by name for a file named alone (decision 370), or in two places (decision 484). */
  resolveUrl?: (place: AssetPlace) => string
  /** The note rendered, whose folder a markdown picture's path is read from (decision 484). */
  notePath?: string
  /**
   * Break a paragraph's lines where they were typed, as a canvas text card does in Obsidian; print and export join
   * them, as CommonMark has it (decision 510).
   */
  keepLineBreaks?: boolean
  /**
   * Where a bare filename lives. `![[shot.png]]` is not a path — paste and drop
   * put the file in this folder, and without it the export looks for the image
   * at the vault root and finds nothing.
   */
  attachmentsFolder?: string
  /**
   * Markdown for `![[note]]` embeds, keyed by the target as written. Resolved
   * by the caller, since only main can see the vault.
   */
  embeds?: Record<string, string>
  /** The output the note's blocks showed, each put under its block (decision 663). */
  outputs?: readonly BlockOutput[]
  /** Guards against an embed cycle. Internal. */
  depth?: number
  /**
   * Footnotes gathered so far. Internal: created by the top-level call and
   * carried into every nested one, so a footnote written inside a callout or an
   * embed still lands in the note list at the foot of the document.
   */
  footnotes?: FootnoteSink
}

/**
 * The running footnote list.
 *
 * Numbering is by first *reference*, not by where the definition sits — that is
 * the convention every typesetter uses, and it is the only one that survives
 * definitions being kept in a block at the bottom of the file.
 */
export interface FootnoteSink {
  /** Keys in the order their markers appeared. */
  order: string[]
  /** The markdown of each note, once its definition has been read. */
  text: Map<string, string>
  /** How many `^[inline]` notes have been seen, for their synthetic keys. */
  inline: number
}

export interface MarkdownResult {
  html: string
  headings: Heading[]
}

const MAX_EMBED_DEPTH = 3

export { escapeHtml }

/**
 * The text an escaped stretch stood for. A link's address, a wikilink's label and a picture's path are read out of
 * text already escaped; escaping them again put `&amp;` on the page where the note said `&` (decision 231).
 */
export function unescapeHtml(input: string): string {
  return input.replace(/&quot;/g, '"').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&')
}

/**
 * `LINK_INSIDE` as the inline pass meets it, in escaped text where a bracket and a double quote are entities. A path
 * in angle brackets, `![pic](<My picture.png>)`, printed as text (decision 292).
 */
const ESCAPED_LINK_INSIDE = String.raw`(?:&lt;(?:(?!&lt;|&gt;)[^\n])*&gt;|(?:[^()\s]|\([^()\s]*\))+)(?:\s+(?:&quot;.*?&quot;|'[^']*'))?`

/** The path an escaped link holds, as a page addresses it. */
function destinationOf(escapedInside: string): string {
  return linkAddress(unescapeHtml(escapedInside))
}

/** Strip a leading YAML frontmatter block, as the index finds it (decision 261). */
export function stripFrontmatter(markdown: string): string {
  return markdown.slice(frontmatterBlock(markdown).length)
}

/**
 * The words printed HTML shows: no tags, no footnote marks. A heading is listed in the contents and the print outline
 * by these; taken from the source with every `* _ ~` dropped, "snake_case" was listed as "snakecase", code lost its
 * stars and a link showed its brackets (decision 254).
 */
function shownText(html: string): string {
  return unescapeHtml(html.replace(/<sup class="md-fn">.*?<\/sup>/g, '').replace(/<[^>]*>/g, '')).trim()
}

/** A stable, readable anchor for a heading, unique within one document. */
function slugify(text: string, taken: Set<string>): string {
  const base =
    text
      .toLowerCase()
      .replace(/[`*_~[\]()$]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'section'
  let id = base
  let n = 2
  while (taken.has(id)) id = `${base}-${n++}`
  taken.add(id)
  return id
}

/**
 * An embed's URL, given the options in force.
 *
 * The attachments-folder rule has to match the editor's or an image that draws
 * on screen goes missing the moment the note is printed.
 */
function assetUrl(spec: EmbedSpec, options: MarkdownOptions): string {
  if (isExternalUrl(spec.target) || !options.resolveUrl) return spec.target
  return options.resolveUrl(assetPlace(spec.target, options.attachmentsFolder ?? 'Attachments', spec.from))
}

/** The folder a markdown picture in the note is read from; the root for a note embedded in it, as before (484). */
const pictureFolder = (options: MarkdownOptions): string | null =>
  options.notePath === undefined || (options.depth ?? 0) > 0 ? null : folderOf(options.notePath)

/**
 * The HTML for an embedded asset.
 *
 * A picture is drawn. A PDF becomes a placeholder the print window fills in
 * with the page itself — see `renderPdfEmbeds` — and which degrades to a link
 * anywhere that step does not run. Everything else is a link, because there is
 * nothing honest to draw for a .zip.
 */
function assetHtml(spec: EmbedSpec, options: MarkdownOptions, block: boolean): string {
  const src = escapeHtml(assetUrl(spec, options))
  const label = escapeHtml(spec.label)

  if (spec.kind === 'image') {
    const size = `${spec.width ? ` width="${spec.width}"` : ''}${spec.height ? ` height="${spec.height}"` : ''}`
    const img = `<img alt="${label}" src="${src}"${size} />`
    return block ? `<figure class="md-figure">${img}</figure>` : img
  }

  if (spec.kind === 'video' || spec.kind === 'audio') {
    const tag = spec.kind
    return `<${tag} class="md-media" controls src="${src}"></${tag}>`
  }

  if (spec.kind === 'pdf' && block) {
    // The caption is a link as well as a label: wherever the page cannot be
    // drawn — an exported HTML file, say — that link is the whole embed.
    return (
      `<figure class="md-pdf" data-pdf="${src}" data-page="${spec.page}">` +
      `<figcaption><a href="${src}">${label}</a></figcaption></figure>`
    )
  }

  return `<a class="md-file" href="${src}">${label}</a>`
}

/**
 * Sentinels around a held span. Private-use code points: they cannot occur in a
 * note, and none of the inline patterns can match across one, so a span that has
 * been pulled out is untouchable until it goes back in.
 */
/**
 * Where a paragraph's line ends in two spaces or a backslash, it breaks, as CommonMark has it; the page had run such
 * lines together and printed the backslash (decision 303). An even run of backslashes is escaped ones, and the
 * paragraph's last line breaks nowhere.
 */
const BREAKS_LINE = /(?: {2,}|(?<!\\)((?:\\\\)*)\\)$/
const HARD_BREAK = '\u0002'

const HOLD_OPEN = '\u{E000}'
const HOLD_CLOSE = '\u{E001}'
const HELD_RE = /\u{E000}(\d+)\u{E001}/gu
// A tag print has written, with the attributes the marks' rules must not read.
const WRITTEN_TAG_RE = /<[a-z][a-z0-9]*\s[^>]*>/g

/**
 * Inline spans.
 *
 * Code and math come out first and go back in last. Both can hold characters
 * the emphasis and link patterns would happily chew through — a `$` inside a
 * code span, an underscore inside a LaTeX subscript — and pulling them out of
 * the string is the only reliable way to keep those patterns off them.
 */
function inline(text: string, options: MarkdownOptions): string {
  const held: string[] = []
  const sources: string[] = []
  const marks: string[] = []
  const hold = (html: string, source: string): string => {
    sources.push(source)
    return `${HOLD_OPEN}${held.push(html) - 1}${HOLD_CLOSE}`
  }
  // The markdown an escaped stretch was written as, held spans and all. An inline footnote keeps this to render at
  // the foot; it had kept the escaped text, so its `&` was escaped twice and its code printed as "undefined".
  const sourceOf = (escaped: string): string => unescapeHtml(escaped).replace(HELD_RE, (_, i: string) => sources[Number(i)])

  let work = text

  // Code spans first: nothing inside one is markup. A span closes on as many backticks as opened it, and one space
  // at each end is padding, as CommonMark has it (decision 231).
  work = work.replace(inlineCodePattern(), (span: string, ticks: string) =>
    hold(`<code>${escapeHtml(codeSpanText(span, ticks))}</code>`, span)
  )

  // Inline math. `\$` is an escaped dollar, and a lone `$` is just a dollar.
  work = work.replace(inlineMathPattern(), (span: string, tex: string) =>
    hold(`<span class="md-math" data-tex="${escapeHtml(tex)}">${escapeHtml(tex)}</span>`, span)
  )

  // A backslash makes the punctuation mark after it a character, never markup (decision 301).
  work = setEscapesAside(work, marks)
  work = escapeHtml(work)
  work = putEscapesBack(work, marks, (mark) => hold(escapeHtml(mark), `\\${mark}`))

  /*
   * Footnotes, both ways of writing one: `[^id]` pointing at a definition
   * elsewhere, and `^[the note itself]` written in place. Both come out as the
   * same numbered marker, because on the page they are the same thing — the
   * difference is only in how the file is kept.
   */
  // Both kinds are read in one pass, so they number in the order they are written: reading the inline ones first
  // had numbered `A[^x] B^[note]` as 2 then 1 (decision 232).
  const sink = options.footnotes
  if (sink) {
    work = work.replace(/\^\[([^\]\n]+)\]|\[\^([^\]]+)\]/g, (_, body: string | undefined, id: string | undefined) => {
      const key = body !== undefined ? `inline-${++sink.inline}` : `ref-${id!.trim()}`
      if (body !== undefined) sink.text.set(key, sourceOf(body))
      let at = sink.order.indexOf(key)
      if (at === -1) at = sink.order.push(key) - 1
      return footnoteMarker(at + 1)
    })
  }

  work = work
    // `![[image.png]]` — an embedded asset mid-sentence. A note embed is left
    // alone: the block pass inlines it, and there is nowhere to put a page here.
    // A note embedded mid-sentence, or one the block pass could not inline, is a link to the note; it had printed
    // as "!" and a link (decision 232).
    .replace(/!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, alias?: string) => {
      const spec = parseEmbed(unescapeHtml(target), alias === undefined ? undefined : unescapeHtml(alias))
      return spec.kind === 'note' ? wikilinkHtml(target, alias) : assetHtml(spec, options, false)
    })
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, alias?: string) => wikilinkHtml(target, alias))
    // A title is read in its escaped form, `&quot;…&quot;`; read as `"…"`, it kept the whole link as text (decision 232).
    .replace(new RegExp(String.raw`!\[([^\]]*)\]\((${ESCAPED_LINK_INSIDE})\)`, 'g'), (_, alt: string, inside: string) =>
      assetHtml(parseEmbed(destinationOf(inside), unescapeHtml(alt), pictureFolder(options)), options, false)
    )
    .replace(
      new RegExp(String.raw`\[([^\]]+)\]\((${ESCAPED_LINK_INSIDE})\)`, 'g'),
      (_, label: string, inside: string) => `<a href="${escapeHtml(destinationOf(inside))}">${label}</a>`
    )
    // Held from the marks' rules, which read an address as text: italics around a link to a Wikipedia page printed
    // with its `_`, and a `*` in an address took an `</em>` into the link's `href` (decision 393).
    .replace(WRITTEN_TAG_RE, (tag: string) => hold(tag, tag))
    // Emphasis only where the marks hug the words, as the editor reads it: `2 * 3 * 4` is arithmetic (decision 231).
    // Bold may hold italics, and be written with underscores around whole words, as the editor draws it (decision 378).
    .replace(BOLD_STARS_RE, '<strong>$1</strong>')
    .replace(BOLD_UNDERSCORES_RE, '$1<strong>$2</strong>')
    .replace(/(^|[^*])\*(?!\s)([^*\n]+?)(?<!\s)\*/g, '$1<em>$2</em>')
    .replace(/(^|\W)_(?!\s)([^_\n]+?)(?<!\s)_(?=\W|$)/g, '$1<em>$2</em>')
    // Struck text hugs its words and may hold a lone `~`, as the editor reads it (decision 392).
    .replace(/~~(?!\s)((?:[^~]|~(?!~))+?)(?<!\s)~~/g, '<del>$1</del>')
    // A highlight as the editor reads it, on one line and hugging its words: it held no `=`, so one holding a link,
    // whose `href=` is written by now, printed with its marks (decision 391).
    .replace(/==(?=\S)([^\n]*?\S)==/g, '<mark>$1</mark>')
    /*
     * Colour, written as `<span style="color:…">` and `<mark
     * style="background:…">`. Only a hex value is let back through: this puts a
     * style attribute into HTML that is written to disk and opened in a
     * browser, and the value came out of a note file — see `safeColour`. A
     * colour that fails the check prints as plain text.
     */
    .replace(
      /&lt;span style=&quot;color:\s*([^&;]+);?\s*&quot;&gt;([\s\S]*?)&lt;\/span&gt;/gi,
      (whole: string, value: string, body: string) => {
        const colour = safeColour(value)
        return colour ? `<span style="color: ${colour}">${body}</span>` : whole
      }
    )
    .replace(
      /&lt;mark style=&quot;background:\s*([^&;]+);?\s*&quot;&gt;([\s\S]*?)&lt;\/mark&gt;/gi,
      (whole: string, value: string, body: string) => {
        const colour = safeColour(value)
        return colour ? `<mark style="background: ${colour}">${body}</mark>` : whole
      }
    )
    // `<u>`, `<sup>` and `<sub>` are markup the editor writes as tags, because
    // markdown has no syntax for any of the three. They come back through the
    // escaping as themselves rather than as visible angle brackets. So do
    // `<b>`, `<i>` and `<s>`, which an import writes where markdown's marks
    // would not be read (third audit, import 14).
    .replace(/&lt;(u|sup|sub|b|i|s)&gt;([\s\S]*?)&lt;\/\1&gt;/gi, (_, tag: string, body: string) =>
      `<${tag.toLowerCase()}>${body}</${tag.toLowerCase()}>`
    )
    // An address in angle brackets prints as the editor draws it. The step below finds an address only after a
    // space, so the page had printed the brackets and linked nothing (decision 332).
    .replace(/&lt;((?:[^\s&]|&(?!lt;|gt;))+)&gt;/g, angleAddressHtml)
    // A bare URL still deserves to be a link on paper, without the full stop after it.
    .replace(/(^|\s|\()(https?:\/\/[^\s<]+)/g, (_, before: string, candidate: string) => {
      const url = bareAddress(candidate)
      return url === null ? before + candidate : `${before}<a href="${url}">${url}</a>${candidate.slice(url.length)}`
    })

  // A held tag may hold what was held before it, as an escape in a link's address.
  for (let last = ''; work !== last; ) {
    last = work
    work = work.replace(HELD_RE, (_, i: string) => held[Number(i)])
  }
  return work
}

/** `<address>`, from escaped text, without its brackets and linked when it is a web address; else as typed. */
function angleAddressHtml(whole: string, escapedInside: string): string {
  const address = unescapeHtml(escapedInside)
  if (!isAngleAddress(address)) return whole
  const url = bareAddress(address)
  if (url === null) return escapedInside
  return `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>${escapeHtml(address.slice(url.length))}`
}

/**
 * A wikilink as print shows it, from text escaped already: the alias, or the note and heading. A link to a heading
 * in this note is labelled with the heading alone.
 */
function wikilinkHtml(target: string, alias: string | undefined): string {
  const [page, anchor] = target.split('#')
  return `<span class="wikilink">${alias ?? (anchor ? (page ? `${page} › ${anchor}` : anchor) : page)}</span>`
}

/** What a callout with no title is titled: its type, with a capital, as Obsidian titles it (decision 324). */
export function calloutTypeTitle(kind: string): string {
  return kind.charAt(0).toUpperCase() + kind.slice(1)
}

/**
 * Obsidian's callout types and their aliases, mapped to the tone the print sheet paints, in the families the editor
 * draws them in; an alias was painted as an unknown type (third audit, editor 9).
 */
const CALLOUT_TONES: Record<string, string> = Object.fromEntries(
  Object.entries({
    info: ['note', 'info', 'todo', 'abstract', 'summary', 'tldr', 'question', 'help', 'faq', 'example'],
    tip: ['tip', 'hint', 'important', 'success', 'check', 'done'],
    warn: ['warning', 'caution', 'attention'],
    danger: ['danger', 'error', 'bug', 'failure', 'fail', 'missing'],
    quote: ['quote', 'cite']
  }).flatMap(([tone, kinds]) => kinds.map((kind) => [kind, tone]))
)

/**
 * `levels: 2-3` inside a ```toc block. Defaults to skipping h1, which in a note
 * with a title is the title said twice.
 */
function tocLevels(body: string): [number, number] {
  const asked = /^\s*levels?\s*:\s*([1-6])\s*(?:-\s*([1-6]))?\s*$/m.exec(body)
  if (!asked) return [2, 6]
  const min = Number(asked[1])
  return [min, asked[2] ? Number(asked[2]) : min]
}

/** Where a contents list will go, and which headings it wants. */
interface TocSlot {
  at: number
  levels: [number, number]
}

function tocPlaceholder(at: number, body: string, slots: TocSlot[]): string {
  slots.push({ at, levels: tocLevels(body) })
  return ''
}

/** The list itself, once every heading in the document has been seen. */
function tocHtml(headings: Heading[], [min, max]: [number, number]): string {
  const listed = headings.filter((h) => h.level >= min && h.level <= max)
  if (listed.length === 0) return ''
  const top = Math.min(...listed.map((h) => h.level))
  const rows = listed
    .map(
      (h) =>
        `<li class="md-toc__row" style="--toc-depth:${h.level - top}">` +
        `<a href="#${h.id}">${escapeHtml(h.text)}</a></li>`
    )
    .join('')
  return `<nav class="md-toc" aria-label="Contents"><p class="md-toc__head">Contents</p><ol class="md-toc__list">${rows}</ol></nav>`
}

/** The superscript a footnote is referred to by, in the text. */
function footnoteMarker(number: number): string {
  return `<sup class="md-fn"><a href="#fn-${number}" id="fnref-${number}">${number}</a></sup>`
}

/**
 * The notes themselves, at the foot of the document.
 *
 * Rendered last so that a footnote may contain anything a paragraph can — and
 * capped, because a note that cites itself would otherwise be a loop rather
 * than a mistake.
 */
function footnoteSection(sink: FootnoteSink, options: MarkdownOptions): string {
  if (sink.order.length === 0) return ''
  const rows: string[] = []
  for (let i = 0; i < sink.order.length && i < 500; i++) {
    const key = sink.order[i]
    const body = sink.text.get(key)
    rows.push(
      `<li class="md-note" id="fn-${i + 1}">` +
        `${body === undefined ? '<em>Missing note.</em>' : inline(body, options)}` +
        ` <a class="md-note__back" href="#fnref-${i + 1}">\u21a9</a></li>`
    )
  }
  return `<section class="md-notes"><ol class="md-notes__list">${rows.join('')}</ol></section>`
}

// Bold's inside: anything but its own mark, or italics written with it, hugging their words.
const BOLD_STARS_RE = /\*\*(?!\s)((?:[^*]|\*(?!\s)[^*\n]+?(?<!\s)\*)+?)(?<!\s)\*\*/g
const BOLD_UNDERSCORES_RE = /(^|\W)__(?!\s)((?:[^_]|_(?!\s)[^_\n]+?(?<!\s)_)+?)(?<!\s)__(?=\W|$)/g

const LIST_ITEM_RE = /^(\s*)(?:([-*+])|(\d+)[.)])\s+(.*)$/
// A line indented under a list item, which belongs to it.
const INDENTED_RE = /^\s{2,}\S/

interface ListFrame {
  kind: 'ul' | 'ol'
  indent: number
  /** An `<li>` still waiting to be closed — a nested list goes inside it. */
  liOpen: boolean
}

/** The classes a task's item and box take for each state but open. */
const TASK_LOOKS: Record<string, { item: string; box: string }> = {
  x: { item: ' task--done', box: ' task__box--done' },
  '/': { item: '', box: ' task__box--doing' },
  '-': { item: ' task--cancelled', box: ' task__box--cancelled' }
}

export function markdownToHtml(markdown: string, options: MarkdownOptions = {}): MarkdownResult {
  const depth = options.depth ?? 0
  // One sink for the whole document, created by the outermost call and passed
  // down from there, so a footnote inside a callout numbers with the rest.
  const footnotes: FootnoteSink = options.footnotes ?? { order: [], text: new Map(), inline: 0 }
  options = { ...options, footnotes }
  // The note's own blocks only: a block in a quote or an embed was not run where the note's were.
  const outputs = outputsMatched(depth === 0 ? (options.outputs ?? []) : [])
  // A setext heading is printed as a `#` one (decision 490).
  const lines = setextAsAtx(withoutHtmlComments(stripFrontmatter(markdown).split(/\r?\n/)))
  const out: string[] = []
  const headings: Heading[] = []
  const slugs = new Set<string>()

  let fence: FenceOpening | null = null
  /** How far the open fence is indented, which its lines lose, as CommonMark takes it off them (decision 380). */
  let fenceIndent = 0
  let fenceLang = ''
  /** Inside a `%%` block, whose lines are dropped rather than rendered. */
  let inComment = false
  /** Where each ```toc block sits in `out`, to be filled in at the end. */
  const tocs: TocSlot[] = []
  let fenceBody: string[] = []
  let mathBody: string[] | null = null
  const lists: ListFrame[] = []
  /**
   * The item above has ended its text, at a blank line or a block indented under it; the list goes on only at
   * another item or an indented line.
   */
  let listGap = false
  let quote: { tone: string; title: string | null; body: string[] } | null = null
  let table: { rows: string[][]; align: CellAlign[] } | null = null
  let paragraph: string[] = []

  const closeLists = (toIndent = -1): void => {
    while (lists.length && lists[lists.length - 1].indent > toIndent) {
      const frame = lists.pop()!
      if (frame.liOpen) out.push('</li>')
      out.push(`</${frame.kind}>`)
    }
  }

  const flushParagraph = (): void => {
    if (paragraph.length === 0) return
    const last = paragraph.length - 1
    const breaking = (line: string): string => {
      const marked = line.replace(BREAKS_LINE, `$1${HARD_BREAK}`)
      return options.keepLineBreaks && marked === line ? `${line.trimEnd()}${HARD_BREAK}` : marked
    }
    const text = paragraph.map((line, n) => (n < last ? breaking(line) : line).trim()).join(' ')
    out.push(`<p>${inline(text, options).replaceAll(`${HARD_BREAK} `, '<br />\n')}</p>`)
    paragraph = []
  }

  const flushTable = (): void => {
    if (!table) return
    const { rows, align } = table
    const [head, ...body] = rows
    const cellAlign = (i: number): string =>
      align[i] && align[i] !== 'left' ? ` style="text-align:${align[i]}"` : ''
    out.push('<table><thead><tr>')
    head.forEach((cell, i) => out.push(`<th${cellAlign(i)}>${inline(cell, options)}</th>`))
    out.push('</tr></thead><tbody>')
    for (const row of body) {
      out.push('<tr>')
      // As many cells as the header has, as GFM reads a row shorter or longer than it (third audit, editor 5).
      head.forEach((_, i) => out.push(`<td${cellAlign(i)}>${inline(row[i] ?? '', options)}</td>`))
      out.push('</tr>')
    }
    out.push('</tbody></table>')
    table = null
  }

  const flushQuote = (): void => {
    if (!quote) return
    // A callout's title is read as one line on its own. Wrapped in `**` and read with the body, a bold word in it
    // closed that bold early and the page printed the stars (decision 307).
    const title = quote.title === null ? null : `<p><strong>${inline(quote.title, options)}</strong></p>`
    const inner = markdownToHtml(quote.body.join('\n'), { ...options, depth: depth + 1 }).html
    const html = [title, inner].filter(Boolean).join('\n')
    out.push(
      quote.tone === 'plain' ? `<blockquote>${html}</blockquote>` : `<div class="callout callout--${quote.tone}">${html}</div>`
    )
    quote = null
  }

  /** Everything that has to end before a new block can start. */
  const closeBlocks = (): void => {
    flushParagraph()
    flushTable()
    flushQuote()
    closeLists()
  }

  /**
   * The list, unless a block starting at `text` is indented under its item, where it belongs. A code block, a quote
   * or a table there closed the list and printed after it (decision 380).
   */
  const closeListsAbove = (text: string): void => {
    if (lists.length > 0 && INDENTED_RE.test(text)) listGap = true
    else closeLists()
  }

  for (const raw of lines) {
    let line = raw.replace(/\t/g, '    ')

    // ---- fenced code, and `$$` display math, which fences the same way
    if (fence !== null) {
      if (closesFence(line, fence)) {
        const body = fenceBody.join('\n')
        const viz = vizKind(fenceLang)
        // A diagram or a drawing goes out as escaped source in a data
        // attribute, to be drawn by whoever renders this: Mermaid needs a DOM
        // to lay out in, and an SVG block has to be scrubbed before it can be
        // trusted. Emitting either as live markup here would hand unchecked
        // content to every consumer of this function at once.
        out.push(
          fenceLang === 'mermaid'
            ? `<figure class="md-mermaid" data-src="${escapeHtml(body)}"><pre>${escapeHtml(body)}</pre></figure>`
            : fenceLang === 'svg'
              ? `<figure class="md-svg" data-src="${escapeHtml(body)}"><pre>${escapeHtml(body)}</pre></figure>`
            // A program figure — a memory diagram, a tree, an algorithm run.
            // Same reasoning: the source travels, and whoever has a DOM draws it.
            : viz
              ? `<figure class="md-viz" data-kind="${viz}" data-src="${escapeHtml(body)}"><pre>${escapeHtml(body)}</pre></figure>`
            // A ```toc fence is the note's own headings. It is emitted as an
            // empty placeholder and filled in after the whole document has
            // been read, because a contents list usually sits above the
            // headings it lists and cannot be written before they are known.
            : fenceLang === 'toc' || fenceLang === 'contents'
              ? tocPlaceholder(out.length, body, tocs)
            // A ```math fence is display maths, the same as `$$`. The editor
            // has always drawn it that way; printing it as a code block was
            // the one place the two disagreed.
            : fenceLang === 'math' || fenceLang === 'latex'
              ? `<div class="md-math md-math--block" data-tex="${escapeHtml(body)}">${escapeHtml(body)}</div>`
              : `<pre class="md-code"${fenceLang ? ` data-lang="${escapeHtml(fenceLang)}"` : ''}><code>${escapeHtml(body)}</code></pre>` +
                outputs.take(fenceLang, body)
        )
        fence = null
        fenceBody = []
      } else {
        fenceBody.push(line.replace(new RegExp(`^ {0,${fenceIndent}}`), ''))
      }
      continue
    }
    if (mathBody !== null) {
      if (line.trim().startsWith('$$')) {
        const tex = mathBody.join('\n')
        out.push(
          `<div class="md-math md-math--block" data-tex="${escapeHtml(tex)}">${escapeHtml(tex)}</div>`
        )
        mathBody = null
      } else {
        mathBody.push(line)
      }
      continue
    }

    /*
     * `%%` … `%%` — a comment block. The one construct here whose whole point
     * is not to be in the output, so it is dropped before anything else looks
     * at it. Inside a code fence it is content, which is why this sits after
     * the fence body above rather than before it.
     */
    if (inComment) {
      if (/^\s*%%\s*$/.test(line)) inComment = false
      continue
    }
    if (/^\s*%%\s*$/.test(line)) {
      closeBlocks()
      inComment = true
      continue
    }

    // Asides go before anything else reads the line, and a line at a time, code spans kept, as the editor and the
    // index read them; cut from a paragraph joined into one line, "a %%x" and "y%% b" made one aside (decision 249).
    // A line that was only an aside is not a blank line, so it leaves the paragraph whole.
    const visible = withoutAsides(line)
    if (!visible.trim() && line.trim()) continue
    line = visible

    // A block id is an anchor, not prose: the editor hides it, and print had shown it (decision 232).
    line = line.replace(/\s\^[A-Za-z0-9-]+\s*$/, '')

    // `!` is allowed in front of the name: it turns the editor's suggestions
    // off for the block and means nothing at all out here — see `fenceInfo`.
    // A fence in a quote is the quote's: its lines are gathered and printed inside it (decision 664).
    const found = fenceOpening(line)
    const opening = found?.depth === 0 ? found : null
    if (opening) {
      flushParagraph()
      flushTable()
      flushQuote()
      closeListsAbove(line)
      fence = opening
      fenceIndent = line.length - line.trimStart().length
      fenceLang = fenceInfo(opening.info).name
      continue
    }
    // `$$…$$` written on one line, which is how most display maths gets typed.
    const oneLineMath = /^\s*\$\$(?!\s*$)([\s\S]+?)\$\$\s*$/.exec(line)
    if (oneLineMath) {
      closeBlocks()
      const tex = oneLineMath[1]
      out.push(`<div class="md-math md-math--block" data-tex="${escapeHtml(tex)}">${escapeHtml(tex)}</div>`)
      continue
    }
    if (/^\s*\$\$\s*$/.test(line)) {
      closeBlocks()
      mathBody = []
      continue
    }

    // ---- blockquotes and callouts, gathered whole and rendered as a unit
    const quoted = /^\s*>\s?(.*)$/.exec(line)
    if (quoted) {
      flushParagraph()
      flushTable()
      closeListsAbove(line)
      if (!quote) {
        // A type may hold a hyphen, as Obsidian's custom callouts do (decision 324).
        const callout = /^\[!([\w-]+)\][+-]?\s*(.*)$/.exec(quoted[1])
        if (callout) {
          const kind = callout[1].toLowerCase()
          const title = callout[2].trim() || calloutTypeTitle(kind)
          quote = { tone: ownEntry(CALLOUT_TONES, kind) ?? 'info', title, body: [] }
          continue
        }
        quote = { tone: 'plain', title: null, body: [] }
      }
      quote.body.push(quoted[1])
      continue
    }
    flushQuote()

    // ---- tables
    if (/^\s*\|.*\|\s*$/.test(line)) {
      flushParagraph()
      closeListsAbove(line)
      const cells = splitRow(line)
      if (TABLE_RULE_RE.test(line.trim())) {
        if (table) table.align = alignmentsOf(line)
      } else if (table) {
        table.rows.push(cells)
      } else {
        table = { rows: [cells], align: [] }
      }
      continue
    }
    flushTable()

    // A blank line closed every list, so a loose list printed as one list per item (decision 373).
    if (!line.trim()) {
      flushParagraph()
      listGap = lists.length > 0
      continue
    }
    const afterGap = listGap
    listGap = false
    if (afterGap && !LIST_ITEM_RE.test(line) && !INDENTED_RE.test(line)) closeLists()

    const heading = /^ {0,3}(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      closeBlocks()
      const level = heading[1].length
      const html = inline(headingText(heading[2]), options)
      const text = shownText(html)
      const id = slugify(text, slugs)
      if (depth === 0) headings.push({ level, text, id })
      out.push(`<h${level} id="${id}">${html}</h${level}>`)
      continue
    }

    // Three or more of one mark, as the editor and CommonMark read a rule; `* * *` printed as a list (decision 379).
    if (/^\s*([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line)) {
      closeBlocks()
      out.push('<hr />')
      continue
    }

    /*
     * `[^1]: the note`. A definition is not body text — it is the content of a
     * marker somewhere above — so it comes out of the flow here and goes back
     * in at the foot of the document. Printing these as paragraphs where they
     * were written, which is what happened before, put the notes in the middle
     * of the page under no heading at all.
     */
    const footnoteDef = /^\[\^([^\]]+)\]:\s*(.*)$/.exec(line)
    if (footnoteDef) {
      closeBlocks()
      const key = `ref-${footnoteDef[1].trim()}`
      footnotes.text.set(key, footnoteDef[2].trim())
      // A definition nobody referenced still deserves to print, at the end.
      if (!footnotes.order.includes(key)) footnotes.order.push(key)
      continue
    }

    // ---- an embed on a line of its own: a note is inlined, a file is a figure
    const embed = /^\s*!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]\s*$/.exec(line)
    // A path may hold balanced brackets, `pic%20(1).png`, as CommonMark reads it (decision 199).
    const mdEmbed = new RegExp(String.raw`^\s*!\[([^\]]*)\]\((${LINK_INSIDE})\)\s*$`).exec(line)
    const spec = embed
      ? parseEmbed(embed[1], embed[2])
      : mdEmbed
        ? parseEmbed(linkAddress(mdEmbed[2]), mdEmbed[1], pictureFolder(options))
        : null

    if (spec && spec.kind !== 'note') {
      closeBlocks()
      out.push(assetHtml(spec, options, true))
      continue
    }

    if (embed) {
      const { name, heading, block } = splitTarget(embed[1])
      // `![[#Part]]` names no note: at the top it is a part of the note being printed (decision 256).
      const source = name ? options.embeds?.[name] : depth === 0 ? markdown : undefined
      if (source !== undefined && depth < MAX_EMBED_DEPTH) {
        closeBlocks()
        // `![[Note#Heading]]` prints the section it names, the same one the
        // editor draws. Printing the whole note instead would put pages of
        // text where the writer asked for a paragraph.
        const section = sliceSection(source, heading, block)
        const label = sectionLabel(name, heading, block)
        out.push(
          section === null
            ? `<section class="md-embed md-embed--missing"><p class="md-embed__from">${escapeHtml(label)}</p><p>No such section.</p></section>`
            : `<section class="md-embed"><p class="md-embed__from">${escapeHtml(label)}</p>${markdownToHtml(section, { ...options, depth: depth + 1 }).html}</section>`
        )
        continue
      }
    }

    // ---- lists, nested by indent
    const item = LIST_ITEM_RE.exec(line)
    if (item) {
      flushParagraph()
      const indent = item[1].length
      const kind: 'ul' | 'ol' = item[2] ? 'ul' : 'ol'
      // A numbered item always has its number.
      const open = kind === 'ul' ? '<ul>' : `<ol start="${item[3]}">`

      closeLists(indent)
      const top = lists[lists.length - 1]

      if (!top || top.indent < indent) {
        // A deeper list belongs *inside* the item above it, so that item's
        // `<li>` is left open rather than closed — `<ul>` as a direct child of
        // `<ul>` is invalid, and browsers only paper over it by accident.
        out.push(open)
        lists.push({ kind, indent, liOpen: false })
      } else {
        if (top.liOpen) out.push('</li>')
        top.liOpen = false
        if (top.kind !== kind) {
          out.push(`</${top.kind}>`)
          lists.pop()
          out.push(open)
          lists.push({ kind, indent, liOpen: false })
        }
      }

      // A task may have no words yet, `- [ ]`, as the task syntax allows (decision 232).
      const task = /^\[([ xX/\-])\](?:\s+(.*))?$/.exec(item[4])
      if (task) {
        const state = task[1].toLowerCase().trim() || 'open'
        // Each state drawn as the editor draws it: a cancelled task printed as an open one (decision 433).
        const look = TASK_LOOKS[state] ?? { item: '', box: '' }
        out.push(
          `<li class="task${look.item}" data-state="${state}">` +
            `<span class="task__box${look.box}" aria-hidden="true"></span>` +
            inline(task[2] ?? '', options)
        )
      } else {
        out.push(`<li>${inline(item[4], options)}`)
      }
      lists[lists.length - 1].liOpen = true
      continue
    }

    // ---- a line of the list item above, indented or not, as CommonMark reads it; after a blank line, a paragraph
    // in the item; or a paragraph
    if (lists.length > 0 && paragraph.length === 0 && !afterGap) {
      out.push(` ${inline(line.trim(), options)}`)
      continue
    }
    paragraph.push(line.replaceAll(HARD_BREAK, '').trimStart())
  }

  if (fence !== null && fenceBody.length) {
    out.push(`<pre class="md-code"><code>${escapeHtml(fenceBody.join('\n'))}</code></pre>`)
  }
  if (mathBody !== null && mathBody.length) {
    const tex = mathBody.join('\n')
    out.push(`<div class="md-math md-math--block" data-tex="${escapeHtml(tex)}">${escapeHtml(tex)}</div>`)
  }
  closeBlocks()

  for (const slot of tocs) out[slot.at] = tocHtml(headings, slot.levels)

  if (depth === 0) {
    const notes = footnoteSection(footnotes, options)
    if (notes) out.push(notes)
  }

  return { html: out.join('\n'), headings }
}

