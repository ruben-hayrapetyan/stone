import { syntaxTree } from '@codemirror/language'
import { linkOpenFor, type LinkOpen } from '../lib/link-open'
import { IS_MAC } from '../lib/keys'
import { PROSE_INDENT_WIDTH } from './code-indent'
import {
  type EditorState,
  EditorSelection,
  Prec,
  type Range,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Text,
  type Transaction
} from '@codemirror/state'
import { fileRefresh, filesChanged } from './file-refresh'
import {
  type Command,
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  ViewPlugin,
  type ViewUpdate
} from '@codemirror/view'
import {
  clickedStatus,
  EMOJI_PRIORITY,
  isOverdue,
  linesWithStatus,
  parseTaskLine,
  TASKS_PLUGIN_FIELDS
} from '@shared/task-syntax'
import { parseEmbed } from '@shared/attachments'
import { folderOf, LINK_INSIDE, linkAddress } from '@shared/markdown-link'
import { safeColour } from '@shared/text-colour'
import { TAG_NAME } from '@shared/note-tags'
import { linkPartBreaks } from '@shared/sections'
import { LinkPartBreak } from './link-parts'
import { fenceInfo as readFence } from '@shared/code-langs'
import { toISODate } from '../lib/dates'
import { collectLatexMacros } from '@shared/latex-macros'
import { alignmentsOf, splitRow, tableSource } from './table'
import { calloutTypeTitle } from '@shared/markdown-html'
import { tableLine } from '@shared/table-model'
import { listGeometry, quotedItems, revealedPrefixes } from './bullets'
import { subtreeEnd } from './lists'
import { notePathFacet, runWidgetRanges } from './run-code'
import { problemsBetween, problemsChanged } from './note-problems'
import { vizKind } from '../viz'
import { isDrawing as isAnimating } from './animate'
import {
  ArrowWidget,
  CheckboxWidget,
  CodeHeaderWidget,
  CollapsedWidget,
  FoldWidget,
  FootnoteRefWidget,
  FootnoteWidget,
  ListMarkerWidget,
  MathWidget,
  VizWidget,
  PropsWidget,
  QueryWidget,
  RuleWidget,
  SvgWidget,
  CalloutTitleWidget,
  TableWidget,
  TocWidget,
  embedWidget,
  focusCell
} from './widgets'
import { MermaidWidget } from './mermaid-widget'
import { scanTokens, webAddresses } from './token-scan'
import { titleFold } from './title-fold'
import { repeatedTitle } from './title-line'
import { hiddenMarkEnd } from './heading-mark'
import { headingFolds, headingLevel } from './heading-fold'
import { changesReveal, comparedLines, editorFocus, liveLines as caretLines, revealHold, revealing, setEditorFocus } from './live-lines'
import { holdRevealWhileClicking } from './click-hold'
import { stepOntoFence } from '../lib/fence-landing'
import { FENCE_RE, MATH_FENCE_RE, fenceField, fencesOf } from './fence-index'
import { fenceIdField } from './fence-ids'
import { framed, quoteFrame } from './quote-frame'
import { fenceBodyLines } from '@shared/fences'
import {
  CALLOUT_OPEN_RE,
  CONFLICT,
  EMBED,
  HEADING,
  INLINE_FOOTNOTE_RE,
  inlineCodeSpans,
  inlineCommentSpans,
  MATH_ALONE,
  MATH_ALONE_RE,
  QUOTE,
  TABLE_ROW,
  TABLE_RULE,
  calloutRuns,
  commentRanges,
  factsOf,
  footnoteNumbers,
  lineFactsField,
  markedFences,
  setextOf
} from './line-facts'
import { onlyClaimed } from './claimed-lines'
import { addressPart, typedAsIs } from './link-marks'
import type { SyntaxNode } from '@lezer/common'
import { inlineMathPattern } from '@shared/inline-math'
import { type SetextHeading } from '@shared/setext'
import { contentsEntries, contentsLevels } from './contents-block'

/**
 * Live preview.
 *
 * The document stays raw markdown — nothing is rewritten. Syntax markers are
 * hidden with replace decorations while the cursor is elsewhere and revealed
 * the moment the caret enters the line, so the file you edit is always exactly
 * the file on disk.
 */

const HIDE = Decoration.replace({})

const HEADING_CLASS: Record<string, string> = {
  ATXHeading1: 'tok-h1',
  ATXHeading2: 'tok-h2',
  ATXHeading3: 'tok-h3',
  ATXHeading4: 'tok-h4',
  ATXHeading5: 'tok-h5',
  ATXHeading6: 'tok-h6',
  SetextHeading1: 'tok-h1',
  SetextHeading2: 'tok-h2'
}

const INLINE_CLASS: Record<string, string> = {
  StrongEmphasis: 'tok-strong',
  Emphasis: 'tok-em',
  Strikethrough: 'tok-strike',
  InlineCode: 'tok-code',
  Blockquote: 'tok-quote'
}

const MARK_NODES = new Set([
  'HeaderMark',
  'EmphasisMark',
  'StrikethroughMark',
  'CodeMark',
  'QuoteMark',
  'LinkMark'
])

const WIKILINK_RE = /(!)?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g
// A path may hold balanced brackets, `pic%20(1).png`, as CommonMark reads it (decision 199).
const MD_IMAGE_RE = new RegExp(String.raw`!\[([^\]]*)\]\((${LINK_INSIDE})\)`, 'g')
const TAG_RE = new RegExp(String.raw`(?:^|\s)(#${TAG_NAME})`, 'gu')
const DUE_RE = /(?:^|\s)(@\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2})?)/g
const SCHED_RE = /(?:^|\s)(~\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2})?)/g
const PRI_RE = /(?:^|\s)(![a-z]+)\b/gi
const EST_RE = /(?:^|\s)(\+\d+(?:\.\d+)?(?:mins?|m|hrs?|h|d))\b/gi
const RECUR_TOKEN_RE = /(?:^|\s)(&(?:daily|weekly|fortnightly|monthly|yearly|annually|weekdays|every [\w ]+?))(?=$|\s)/gi
const BLOCK_ID_RE = /\s(\^[A-Za-z0-9-]+)\s*$/
/** A link whose note shows its card on hover: a wikilink, or a markdown link, which had none (decision 596). */
const HOVERED_LINK = '[data-wikilink], [data-href]'
const FOOTNOTE_REF_RE = /\[\^([^\]]+)\]/g
const FOOTNOTE_DEF_RE = /^\[\^([^\]]+)\]:/
/**
 * `$…$`, by the rule the exporter uses too, so a note prints as it was
 * written; two prices on a line are not an equation (decision 240).
 */
const INLINE_MATH_RE = inlineMathPattern()
const HIGHLIGHT_RE = /==(?=\S)([^\n]*?\S)==/g

/**
 * The inline HTML tags that stand in for markdown Stone has no syntax for:
 * underline, and the two that carry meaning in a formula or a citation rather
 * than decoration. Written as tags because markdown never grew any of the
 * three, and every renderer downstream already understands these.
 */
/**
 * Colour, written as the tags every other renderer understands. The quotes are
 * required and the value must be a hex — see `safeColour` — because this ends
 * up in a `style` attribute and the source of it is a file from anywhere.
 */
const COLOUR_MARKUP = [
  {
    tag: 'span',
    cls: 'tok-ink',
    property: 'color',
    re: /<span style="color:\s*([^";]+);?\s*">([\s\S]*?)<\/span>/gi
  },
  {
    tag: 'mark',
    cls: 'tok-wash',
    property: 'background',
    re: /<mark style="background:\s*([^";]+);?\s*">([\s\S]*?)<\/mark>/gi
  }
] as const

const TAG_MARKUP = [
  { name: 'u', cls: 'tok-underline', re: /<u>(?=\S)([^\n]*?\S)<\/u>/gi },
  { name: 'sup', cls: 'tok-sup', re: /<sup>(?=\S)([^\n]*?\S)<\/sup>/gi },
  { name: 'sub', cls: 'tok-sub', re: /<sub>(?=\S)([^\n]*?\S)<\/sub>/gi },
  // Written by an import where markdown's marks would not be read, as between `guide` and `(important)`.
  { name: 'b', cls: 'tok-strong', re: /<b>(?=\S)([^\n]*?\S)<\/b>/gi },
  { name: 'i', cls: 'tok-em', re: /<i>(?=\S)([^\n]*?\S)<\/i>/gi },
  { name: 's', cls: 'tok-strike', re: /<s>(?=\S)([^\n]*?\S)<\/s>/gi }
] as const

/**
 * Code is not prose, so the spellchecker has no business red-lining it. The
 * attribute goes on the element holding the code — Chromium walks up from each
 * text node to the nearest ancestor that states a preference — which turns
 * checking off for that run only, leaving the surrounding sentence checked.
 */
const NO_SPELLCHECK = { spellcheck: 'false' }

/**
 * ASCII arrows. `->` and `<-` must not be part of a longer run — `-->` and
 * `<->` are their own thing, and mangling half of one is worse than leaving it
 * alone — and `^|` `v|` must not be the tail of a word, so a table cell ending
 * in "Nov|" stays "Nov|".
 */
const ARROW_RE = /(?<![-<>=])(?:->|<-)(?![->=])|(?<![\p{L}\p{N}])(?:\^|v)\|(?!\|)/gu
const ARROW_GLYPH: Record<string, string> = {
  '->': '→',
  '<-': '←',
  '^|': '↑',
  'v|': '↓'
}

/**
 * Whether an `algo` block is waiting on a request that is actually running.
 *
 * The block says which request it belongs to, and only this session knows
 * whether that request is still out — a placeholder left behind by a restart
 * describes something nothing is going to finish, and the figure says so
 * rather than shimmering at the reader forever.
 */
function awaitingClaude(body: string): boolean {
  const id = /^\s*pending:\s*(\S+)\s*$/m.exec(body)?.[1]
  return id !== undefined && isAnimating(id)
}

/** Cheap enough to run per line: does this line open a list item at all? */
const LIST_LINE_RE = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]/

/**
 * The last line of the document's leading YAML block, or 0 when it has none.
 *
 * Frontmatter looks like prose to every line-by-line scan in this file and is
 * not: `- release` under a `tags:` key is a YAML sequence, and drawing a bullet
 * on it would be the editor lying about what the file says.
 */
function frontmatterEnd(doc: Text): number {
  if (doc.lines < 2 || doc.line(1).text.trim() !== '---') return 0
  for (let n = 2; n <= doc.lines; n++) {
    if (doc.line(n).text.trim() === '---') return n
  }
  return 0
}

// ---------------------------------------------------------------- folding

/** Headings, list items and callouts the user has collapsed, as start lines. */
export const toggleFold = StateEffect.define<number>()
/** Replaces the whole set of folds, for fold all and unfold all. */
const setFolds = StateEffect.define<Set<number>>()

export const foldedLines = StateField.define<Set<number>>({
  /*
   * A callout written `> [!note]-` opens collapsed, which is the whole reason
   * Obsidian's fold marker exists: a long aside can sit in the document
   * without being read every time the note is. `+` is the same callout stated
   * the other way round, and starts open.
   */
  create: (state) => {
    const folded = new Set<number>()
    for (const run of calloutRuns(state.doc)) {
      if (run.fold === '-' && run.end > run.start) folded.add(run.start)
    }
    return folded
  },
  update(value, tr) {
    let next = value
    for (const effect of tr.effects) {
      if (effect.is(setFolds)) next = effect.value
      if (!effect.is(toggleFold)) continue
      next = new Set(next)
      if (next.has(effect.value)) next.delete(effect.value)
      else next.add(effect.value)
    }
    return next
  }
})

/** The last line belonging to a heading's section, or to a list item's children. */
function sectionEnd(state: EditorState, lineNumber: number): number {
  const doc = state.doc
  const text = doc.line(lineNumber).text

  // A code block folds its code and keeps both fences: the header row with its
  // copy button stays, and so does the run button and output under the block.
  // Checked first, as a `# comment` inside one is code, not a heading.
  if (FENCE_RE.test(text) || MATH_FENCE_RE.test(text) || /^\s*#/.test(text)) {
    const fence = fencesOf(doc).get(lineNumber)
    if (fence && fence.start === lineNumber) return fence.end > 0 ? fence.end - 1 : lineNumber
    if (fence) return lineNumber
  }

  const level = headingLevel(text)
  if (level > 0) {
    for (let n = lineNumber + 1; n <= doc.lines; n++) {
      const next = headingLevel(doc.line(n).text)
      if (next > 0 && next <= level) return n - 1
    }
    return doc.lines
  }

  // A callout owns the run of quoted lines under it. Only one written with a
  // fold marker collapses: `> [!note]` with no marker is a panel the writer
  // meant to be read, and giving every one of them a twisty would put a
  // control on most of the callouts in most vaults.
  const callout = CALLOUT_OPEN_RE.exec(text)
  if (callout) {
    if (!callout[3]) return lineNumber
    const run = calloutRuns(doc).find((one) => one.start === lineNumber)
    return run ? run.end : lineNumber
  }

  // A list item owns its children, which is the same span the outline commands
  // move and indent — folding one and dragging one must agree about where it
  // ends, so both ask the same function.
  if (LIST_LINE_RE.test(text)) return subtreeEnd(doc, lineNumber, PROSE_INDENT_WIDTH)

  return lineNumber
}

/** True when this line owns something worth collapsing. */
export function isFoldable(state: EditorState, lineNumber: number): boolean {
  const level = headingLevel(state.doc.line(lineNumber).text)
  if (level > 0 && !fencesOf(state.doc).has(lineNumber)) return headingFolds(state.doc, lineNumber, level)
  return sectionEnd(state, lineNumber) > lineNumber
}

/** Every heading, list item, callout and code block that can collapse, as VS Code's Fold All finds them. */
function foldableStarts(state: EditorState): Set<number> {
  const doc = state.doc
  const fences = fencesOf(doc)
  const frontmatter = frontmatterEnd(doc)
  // A first heading that only repeats the note's name is hidden, so folding its section would leave nothing in
  // sight but one placeholder for the whole note (decision 204).
  const title = repeatedTitle(doc, state.facet(notePathFacet))
  const starts = new Set<number>()
  for (let n = frontmatter + 1; n <= doc.lines; n++) {
    const fence = fences.get(n)
    if (fence && fence.start !== n) continue
    if (n === title?.fromLine) continue
    if (isFoldable(state, n)) starts.add(n)
  }
  return starts
}

export function foldAll(view: EditorView): boolean {
  view.dispatch({ effects: setFolds.of(foldableStarts(view.state)) })
  return true
}

export function unfoldAll(view: EditorView): boolean {
  view.dispatch({ effects: setFolds.of(new Set()) })
  return true
}

function buildFolds(state: EditorState): DecorationSet {
  const folded = state.field(foldedLines, false)
  if (!folded || folded.size === 0) return Decoration.none

  const ranges: Range<Decoration>[] = []
  for (const start of [...folded].sort((a, b) => a - b)) {
    if (start > state.doc.lines) continue
    const end = sectionEnd(state, start)
    if (end <= start) continue
    const from = state.doc.line(start).to
    const to = state.doc.line(Math.min(end, state.doc.lines)).to
    ranges.push(
      Decoration.replace({
        widget: new CollapsedWidget(end - start),
        block: false
      }).range(from, to)
    )
  }
  return Decoration.set(ranges, true)
}

const foldDecorations = StateField.define<DecorationSet>({
  create: (state) => buildFolds(state),
  update: (value, tr) => (tr.docChanged || tr.effects.length > 0 ? buildFolds(tr.state) : value),
  provide: (field) => EditorView.decorations.from(field)
})

// ------------------------------------------------------------- decorations

interface Collected {
  ranges: Range<Decoration>[]
  replaced: { from: number; to: number }[]
}

function overlapsReplace(state: Collected, from: number, to: number): boolean {
  return state.replaced.some((r) => from < r.to && to > r.from)
}

function pushReplace(state: Collected, from: number, to: number, deco = HIDE): void {
  if (from >= to || overlapsReplace(state, from, to)) return
  state.replaced.push({ from, to })
  state.ranges.push(deco.range(from, to))
}

function pushMark(state: Collected, from: number, to: number, deco: Decoration): void {
  if (from >= to) return
  state.ranges.push(deco.range(from, to))
}

export interface LivePreviewHandlers {
  /** `how` says where a modified click asked for it to open; a plain click follows it in place. */
  onOpenWikilink: (target: string, how?: LinkOpen) => void
  onOpenUrl: (url: string) => void
  /** A markdown link's `href`, as written, to read against the note it is in (decision 194). */
  onOpenHref: (href: string, how?: LinkOpen) => void
  onSelectTag: (tag: string) => void
  loadEmbed: (
    target: string
  ) => Promise<{ title: string; body: string; missing?: boolean } | null>
  /** Open an embedded file — a PDF, or anything with no viewer here. */
  onOpenAsset: (target: string, from: string | null) => void
  attachmentsFolder: () => string
  onHoverLink?: (target: string, rect: DOMRect) => void
  /** A markdown link's address, hovered, for its note's card as a wikilink has (decision 596). */
  onHoverHref?: (href: string, rect: DOMRect) => void
  onHoverEnd?: () => void
}

// ------------------------------------------------------- block decorations

const macrosByVersion = new WeakMap<Text, ReturnType<typeof collectLatexMacros>>()

/** The note's maths macros, read once per version of the note rather than by each pass over it. */
function macrosOf(doc: Text): ReturnType<typeof collectLatexMacros> {
  let macros = macrosByVersion.get(doc)
  if (macros === undefined) {
    macros = collectLatexMacros(doc.toString())
    macrosByVersion.set(doc, macros)
  }
  return macros
}

/**
 * Makes formulas with the note's macros, read when the first is made. Most keys have no formula on screen, and reading
 * the macros reads the whole note: 7 ms a key in 60,000 lines (decision 656).
 */
function formulasOf(doc: Text): (tex: string, display: boolean) => MathWidget {
  let read: { macros: ReturnType<typeof collectLatexMacros>; key: string } | null = null
  return (tex, display) => {
    read ??= { macros: macrosOf(doc), key: JSON.stringify(macrosOf(doc)) }
    return new MathWidget(tex, display, read.macros, read.key)
  }
}

/**
 * Shift-Enter inside a fenced block: get out of it.
 *
 * A code block swallows Tab and Enter, so once the caret is in one there is no
 * key that leads back to the prose, and the mouse is not always an option — a
 * block that ends the note has nothing beneath it to click. A drawn block
 * (a diagram, an equation) shows its source while the caret is in it and the
 * figure once it is not, so for those this is also what draws them.
 *
 * The caret goes to the first line after the closing fence, or to a fresh one
 * when the block is the last thing in the note. Anywhere else it declines, and
 * Shift-Enter keeps its ordinary meaning.
 */
export function finishFigureAtCursor(view: EditorView): boolean {
  const { doc, selection } = view.state
  const line = doc.lineAt(selection.main.head).number
  const fence = fencesOf(doc).get(line)
  if (!fence || fence.end <= fence.start) return false

  if (fence.end < doc.lines) {
    view.dispatch({ selection: { anchor: doc.line(fence.end + 1).from }, scrollIntoView: true })
  } else {
    const end = doc.line(fence.end).to
    view.dispatch({
      changes: { from: end, insert: '\n' },
      selection: { anchor: end + 1 },
      scrollIntoView: true
    })
  }
  return true
}

/**
 * Fence languages that are drawn as something else entirely: a diagram, an
 * equation, a query, a figure, a contents list. Everything else is code, and
 * gets the header bar.
 */
const DRAWN_FENCES = new Set(['mermaid', 'svg', 'math', 'latex', 'stone', 'query', 'toc', 'contents'])

function isPlainCode(lang: string): boolean {
  const { name } = readFence(lang)
  return !DRAWN_FENCES.has(name) && !vizKind(name)
}

/** `$$…$$` on a single line — display maths without the two extra lines. */
const EMBED_ALONE_RE = /^!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/
// A path may hold balanced brackets, `pic%20(1).png`, as CommonMark reads it (decision 199).
const IMAGE_ALONE_RE = new RegExp(String.raw`^!\[([^\]]*)\]\((${LINK_INSIDE})\)$`)

interface BlockRegion {
  fromLine: number
  toLine: number
  deco: Decoration
  /** Tables are navigated into rather than onto — see `focusTableCell`. */
  table: boolean
}

interface BlockLayer {
  /** Line numbers the block layer owns, so the inline pass leaves them alone. */
  claimed: Set<number>
  /** The same regions as spans, for cursor motion that has to step over them. */
  regions: BlockRegion[]
  set: DecorationSet
}

/**
 * The replacements that take whole lines: diagrams, display maths, GFM tables,
 * and embeds sitting alone on a line.
 *
 * These have to be served from a state field rather than from the view plugin.
 * CodeMirror rejects both block decorations and decorations spanning a line
 * break when they arrive from a plugin — it throws a RangeError, tears the
 * plugin down, and every other live-preview decoration goes with it. One table
 * anywhere in a note was enough to drop the whole editor back to raw markdown,
 * which is why the table never drew.
 */
function computeBlockRegions(state: EditorState, handlers: LivePreviewHandlers): BlockRegion[] {
  const doc = state.doc
  const regions: BlockRegion[] = []
  const attachments = handlers.attachmentsFolder()
  const noteFolder = folderOf(state.facet(notePathFacet))
  const taken = new Set<number>()
  const formula = formulasOf(doc)

  const liveLines = caretLines(state)

  // The one table the user asked to see as markdown, if any.
  const openSource = state.field(tableSource, false) ?? null
  const sourceLines = new Set<number>(openSource === null ? [] : [openSource])
  // A table a comparison changes shows as markdown, so its old rows can be shown (decision 165).
  const compared = comparedLines(state)

  const sectionLive = (from: number, to: number): boolean => {
    for (let n = from; n <= to; n++) if (liveLines.has(n)) return true
    return false
  }

  const claim = (fromLine: number, toLine: number, deco: Decoration, table = false): void => {
    for (let n = fromLine; n <= toLine; n++) taken.add(n)
    regions.push({ fromLine, toLine, deco, table })
  }

  const fences = fencesOf(doc)
  // What each line is, kept up as the note is edited: the passes below test
  // these rather than reading every line of the note again (decision 128).
  const facts = factsOf(doc)

  // Whole-fence widgets: mermaid and display maths stand in for the block.
  // Display maths arrives here as either a `$$` region or a ```math fence — the
  // scan labels both `math`, so they render identically.
  for (const fence of fences.regions) {
    if (fence.end <= fence.start) continue

    // `!` in front of the name only turns suggestions off — see `fenceInfo`.
    const lang = readFence(fence.lang).name
    const isDiagram = lang === 'mermaid'
    // A drawing: the block holds SVG, for the pictures Mermaid has no grammar
    // for. Scrubbed before it is drawn — see `lib/svg`.
    const isDrawing = lang === 'svg'
    const isMath = lang === 'math' || lang === 'latex'
    // `stone` blocks are queries — a saved view, or one described in place.
    const isQuery = lang === 'stone' || lang === 'query'
    // A `toc` block is the note's own headings, listed where it was written.
    const isToc = lang === 'toc' || lang === 'contents'
    // `memory`, `tree` and `algo` blocks are program figures — see `viz/`.
    const figure = vizKind(lang)
    if (!isDiagram && !isDrawing && !isMath && !isQuery && !isToc && !figure) continue
    if (sectionLive(fence.start, fence.end)) continue

    const body = fenceLines(doc, fence.start, fence.end)
    const widget = figure
      ? new VizWidget(figure, body, figure === 'algo' && awaitingClaude(body))
      : isDiagram
        ? new MermaidWidget(body)
        : isDrawing
          ? new SvgWidget(body)
          : isQuery
            ? new QueryWidget(body)
            : isToc
              ? new TocWidget(contentsEntries(doc.toString(), body), contentsLevels(body))
              : formula(body, true)
    // A figure in a callout or a quote is drawn in its tint or beside its bar (decision 664).
    const frame = quoteFrame(doc, fence.start, fence.end, fence.depth)
    claim(fence.start, fence.end, Decoration.replace({ widget: framed(widget, frame), block: true }))
  }

  // GFM tables, in prose, a quote or a callout (third audit, editor 6): the rows of one are as deep in quotes.
  const row = (line: number): ReturnType<typeof tableLine> => tableLine(doc.line(line).text)
  let n = 1
  while (n <= doc.lines) {
    if (!facts.is(n, TABLE_ROW) || taken.has(n) || fences.has(n)) {
      n++
      continue
    }

    const depth = row(n).depth
    let end = n
    while (
      end + 1 <= doc.lines &&
      !fences.has(end + 1) &&
      facts.is(end + 1, TABLE_ROW) &&
      row(end + 1).depth === depth
    ) {
      end++
    }

    // Two rows minimum, the second being the alignment rule, or it is not a table.
    if (end > n && facts.is(n + 1, TABLE_RULE)) {
      // Unlike every other block here, a table stays rendered while the caret
      // is inside it: its cells are editable, so showing source would replace
      // the grid being edited. `showTableSource` is the deliberate way out.
      if (!sourceLines.has(n) && !Array.from({ length: end - n + 1 }, (_, i) => n + i).some((line) => compared.has(line))) {
        const align = alignmentsOf(row(n + 1).row)
        const rows: string[][] = []
        for (let i = n; i <= end; i++) {
          if (i === n + 1) continue
          rows.push(splitRow(row(i).row))
        }
        const widget = new TableWidget(rows, align, n, quoteFrame(doc, n, end, depth))
        claim(n, end, Decoration.replace({ widget, block: true }), true)
      }
      n = end + 1
      continue
    }

    n++
  }

  // `$$E = mc^2$$` written on one line. The multi-line form is a fence and the
  // scan above has already claimed it; this is the shorthand people actually
  // type, and it centres the same way.
  for (let line = 1; line <= doc.lines; line++) {
    if (!facts.is(line, MATH_ALONE) || taken.has(line) || fences.has(line) || liveLines.has(line)) continue
    const inline = MATH_ALONE_RE.exec(doc.line(line).text.trim())!
    claim(
      line,
      line,
      Decoration.replace({ widget: formula(inline[1], true), block: true })
    )
  }

  // An embed alone on its line is a figure, not a word inside a sentence.
  for (let line = 1; line <= doc.lines; line++) {
    if (!facts.is(line, EMBED) || taken.has(line) || fences.has(line) || liveLines.has(line)) continue
    const text = doc.line(line).text.trim()

    const wiki = EMBED_ALONE_RE.exec(text)
    if (wiki) {
      const widget = embedWidget(parseEmbed(wiki[1], wiki[2]), attachments, true, handlers)
      claim(line, line, Decoration.replace({ widget, block: true }))
      continue
    }

    // `![alt](path)` alone on its line. The alt text carries any size, and the
    // path decides the widget — a `.pdf` written this way is still a PDF.
    const image = IMAGE_ALONE_RE.exec(text)
    if (image) {
      claim(
        line,
        line,
        Decoration.replace({
          widget: embedWidget(parseEmbed(linkAddress(image[2]), image[1], noteFolder), attachments, true, handlers),
          block: true
        })
      )
    }
  }

  return regions
}

function buildBlockLayer(state: EditorState, handlers: LivePreviewHandlers): BlockLayer {
  const regions = computeBlockRegions(state, handlers).sort((a, b) => a.fromLine - b.fromLine)
  const claimed = new Set<number>()
  const ranges: Range<Decoration>[] = []

  for (const region of regions) {
    for (let n = region.fromLine; n <= region.toLine; n++) claimed.add(n)
    ranges.push(region.deco.range(state.doc.line(region.fromLine).from, state.doc.line(region.toLine).to))
  }

  // The run bar under a code block. It inserts rather than replaces, so it is
  // not a region and claims no lines — the fence keeps its own plate and stays
  // editable underneath.
  for (const run of runWidgetRanges(state)) {
    if (claimed.has(state.doc.lineAt(run.from).number)) continue
    ranges.push(run)
  }

  return { claimed, regions, set: Decoration.set(ranges, true) }
}

/** The code between a fence's lines, without the quote marks of one in a callout or a quote (decision 664). */
function fenceLines(doc: Text, start: number, end: number): string {
  const lines: string[] = []
  for (let n = start + 1; n < end; n++) lines.push(doc.line(n).text)
  return fenceBodyLines(doc.line(start).text, lines).join('\n')
}

/** The first and last lines that ranges of the note cover, or none. */
function linesIn(doc: Text, ranges: readonly { from: number; to: number }[]): { from: number; to: number } {
  if (ranges.length === 0) return { from: 1, to: 0 }
  return { from: doc.lineAt(ranges[0].from).number, to: doc.lineAt(ranges[ranges.length - 1].to).number }
}

function buildDecorations(
  view: EditorView,
  handlers: LivePreviewHandlers,
  claimed: Set<number>
): DecorationSet {
  const state: Collected = { ranges: [], replaced: [] }
  const doc = view.state.doc
  const todayISO = toISODate(new Date())
  const attachments = handlers.attachmentsFolder()
  const noteFolder = folderOf(view.state.facet(notePathFacet))
  const formula = formulasOf(doc)
  const facts = factsOf(doc)

  // Lines holding a cursor show their raw markers so they stay editable.
  const liveLines = caretLines(view.state)

  const isLive = (pos: number): boolean => liveLines.has(doc.lineAt(pos).number)
  const underlines = new Set(setextOf(doc).map((heading) => heading.underline + 1))

  const fenceInfo = fencesOf(doc)
  const commentLines = commentRanges(doc)
  // Only the lines on screen are read, numbered and laid out (decision 128).
  const onScreen = linesIn(doc, view.visibleRanges)
  // First, so a setext underline is hidden whole: `=====` was read as `==` highlight marks around a `=`.
  setextMarks(doc, liveLines, onScreen, state)
  const noteNumbers = footnoteNumbers(doc, onScreen.from, onScreen.to)
  const frontmatter = frontmatterEnd(doc)
  const lists = listGeometry(
    doc,
    PROSE_INDENT_WIDTH,
    (n) => fenceInfo.has(n) || n <= frontmatter,
    onScreen
  )
  const shown = revealing(view.state)
  const rawPrefix = shown.focused ? revealedPrefixes(shown.selection, doc, lists) : new Set<number>()
  const quoted = quotedItems(doc, onScreen)

  // ---- pass 1: inline tokens Stone owns, which lezer knows nothing about ----

  for (const { from, to } of view.visibleRanges) {
    let line = doc.lineAt(from)
    while (line.from <= to) {
      const text = line.text
      const base = line.from
      const live = liveLines.has(line.number)
      // Inline code shows what was typed, so nothing that starts inside a code span is drawn (decision 218).
      let codeSpans: Array<[number, number]> | null = null
      const inCode = (at: number): boolean =>
        (codeSpans ??= inlineCodeSpans(text)).some(([from, until]) => at >= from && at < until)

      /*
       * The opening line of a plain code fence, drawn as the block's header.
       *
       * Only for fences nothing else claims: a `mermaid`, `svg`, `stone` or
       * `memory` block is replaced whole by its own widget, and a header on one
       * would be a label on a picture. Bare ``` fences get one too — the copy
       * button is the point, and the label is simply empty.
       */
      const fence = fenceInfo.get(line.number)
      if (
        !live &&
        fence &&
        fence.start === line.number &&
        fence.end > line.number &&
        !claimed.has(line.number) &&
        isPlainCode(fence.lang)
      ) {
        const code = fenceLines(doc, fence.start, fence.end)
        pushReplace(state, base, line.to, Decoration.replace({ widget: new CodeHeaderWidget(fence.lang, code) }))
      }

      // Lines the block layer has replaced wholesale are not ours to decorate;
      // overlapping the two would put a mark inside a replaced range. Git's conflict lines show as written.
      if (claimed.has(line.number) || fenceInfo.has(line.number) || facts.is(line.number, CONFLICT)) {
        if (line.to >= doc.length) break
        line = doc.lineAt(line.to + 1)
        continue
      }

      // `> [!tip] Heading` — hide the marker and bold what follows it. The
      // tint and the glyph already say what kind of callout this is.
      //
      // The fold marker goes with it. `-` and `+` are a *control*, not content:
      // they say the callout collapses and how it opens, and leaving them on
      // the page as two stray characters after the title is exactly the kind of
      // syntax showing through that live preview exists to take away.
      const callout = CALLOUT_OPEN_RE.exec(text)
      if (callout) {
        const marker = `[!${callout[2]}]${callout[3] ?? ''}`
        const markFrom = base + callout[1].length
        const markTo = markFrom + marker.length
        const untitled = doc.sliceString(markTo, line.to).trim() === ''
        if (live) {
          pushMark(state, markFrom, markTo, Decoration.mark({ class: 'tok-mark' }))
        } else if (untitled) {
          const widget = new CalloutTitleWidget(calloutTypeTitle(callout[2].toLowerCase()))
          pushReplace(state, markFrom, line.to, Decoration.replace({ widget }))
        } else {
          // Swallow the trailing space too, so the title starts at the padding
          // the callout reserves rather than one space inside it.
          pushReplace(state, markFrom, base + callout[0].length)
        }
        if (line.to > markTo && !(untitled && !live)) {
          pushMark(state, markTo, line.to, Decoration.mark({ class: 'tok-callout-label' }))
        }
      }

      /*
       * The list prefix: indentation, marker and the gap after it, drawn as one
       * thing in a column of its own.
       *
       * The *indentation* goes into the widget too, which is the whole reason
       * a list can be laid out on an even grid while the file keeps the two,
       * three or four spaces that were actually typed. It all comes back the
       * moment the selection reaches into the prefix — see `revealedPrefixes`,
       * which is deliberately narrower than the rest of this pass's `live`.
       */
      const item = lists.get(line.number)
      const tidy = item !== undefined && !rawPrefix.has(line.number)
      const inQuote = quoted.get(line.number)

      const task = parseTaskLine(text, '', 0)
      if (task) {
        // Swallow the list marker along with the brackets, so the row reads as
        // a checkbox rather than as "- [ ]" with a box tacked on.
        // A task in a quote or a callout is drawn past its `>` marks, the space after it swallowed as on the grid
        // (decision 491).
        const prefix = /^(\s*)(?:[-*+]|\d+[.)])\s+\[[ xX/-]\]/.exec(text)
        const boxStart =
          base + (tidy ? 0 : inQuote ? inQuote.markerAt : prefix ? prefix[1].length : text.indexOf('['))
        const boxEnd =
          base + (tidy ? item.prefix : inQuote ? inQuote.prefix : prefix ? prefix[0].length : text.indexOf('[') + 3)
        pushReplace(
          state,
          boxStart,
          boxEnd,
          Decoration.replace({ widget: new CheckboxWidget(task.status) })
        )
        if (task.status === 'done' || task.status === 'cancelled') {
          const cls = task.status === 'done' ? 'tok-task-done' : 'tok-task-cancelled'
          pushMark(state, boxEnd, line.to, Decoration.mark({ class: cls }))
        }
      } else if (tidy) {
        pushReplace(
          state,
          base,
          base + item.prefix,
          Decoration.replace({
            widget: new ListMarkerWidget(item.depth, item.ordered ? item.marker : null)
          })
        )
      } else if (inQuote && !live) {
        // An item in a quote gets its bullet where it stands; the grid's indent would undo the quote's (decision 491).
        pushReplace(
          state,
          base + inQuote.markerAt,
          base + inQuote.prefix,
          Decoration.replace({
            widget: new ListMarkerWidget(inQuote.depth, inQuote.ordered ? inQuote.marker : null)
          })
        )
      }

      const scan = (re: RegExp, make: (value: string) => Decoration | null, group = 1): void => {
        for (const token of scanTokens(text, re, group)) {
          if (inCode(token.from)) continue
          const deco = make(token.value)
          if (deco) pushMark(state, base + token.from, base + token.to, deco)
        }
      }

      scan(DUE_RE, (value) => {
        // By the views' rule, so a cancelled task's day isn't late either (decision 429).
        const overdue = !!task && isOverdue({ status: task.status, due: value.slice(1, 11) }, todayISO)
        return Decoration.mark({ class: overdue ? 'tok-due tok-due--overdue' : 'tok-due' })
      })
      scan(SCHED_RE, () => Decoration.mark({ class: 'tok-due' }))
      scan(EST_RE, () => Decoration.mark({ class: 'tok-est' }))
      scan(RECUR_TOKEN_RE, () => Decoration.mark({ class: 'tok-recur' }))
      scan(PRI_RE, (value) => {
        const level = value.slice(1).toLowerCase()
        if (!['urgent', 'high', 'medium', 'med', 'low'].includes(level)) return null
        return Decoration.mark({ class: `tok-pri tok-pri--${level}` })
      })
      // Obsidian Tasks' fields, marked as Stone's own are, overdue dates red (third audit, editor 11).
      scan(TASKS_PLUGIN_FIELDS.due, (value) => {
        const overdue = !!task && isOverdue({ status: task.status, due: value.slice(-10) }, todayISO)
        return Decoration.mark({ class: overdue ? 'tok-due tok-due--overdue' : 'tok-due' })
      })
      scan(TASKS_PLUGIN_FIELDS.scheduled, () => Decoration.mark({ class: 'tok-due' }))
      scan(TASKS_PLUGIN_FIELDS.recur, () => Decoration.mark({ class: 'tok-recur' }))
      scan(TASKS_PLUGIN_FIELDS.priority, (mark) =>
        Decoration.mark({ class: `tok-pri tok-pri--${EMOJI_PRIORITY[mark]}` })
      )
      scan(TAG_RE, (value) =>
        Decoration.mark({ class: 'tok-tag', attributes: { 'data-tag': value.slice(1) } })
      )
      for (const address of webAddresses(text)) {
        pushMark(
          state,
          base + address.from,
          base + address.to,
          Decoration.mark({ class: 'tok-link', attributes: { 'data-url': address.value } })
        )
      }

      // `^block-id` — an anchor, not prose. Dimmed, and hidden when idle.
      const blockId = BLOCK_ID_RE.exec(text)
      if (blockId) {
        const start = base + blockId.index + 1
        const end = start + blockId[1].length
        if (live) pushMark(state, start, end, Decoration.mark({ class: 'tok-blockid' }))
        else pushReplace(state, start - 1, end)
      }

      // A reference is drawn as its number, counted with the inline ones as the export counts them; it read `^note`
      // beside an inline `1` (third audit, editor 13). Its label shows while its line is edited.
      for (const token of scanTokens(text, FOOTNOTE_REF_RE, 0)) {
        if (inCode(token.from)) continue
        const id = token.value.slice(2, -1)
        const number = noteNumbers.get(base + token.from)
        if (live || number === undefined) {
          pushMark(state, base + token.from, base + token.to, Decoration.mark({
            class: 'tok-footnote',
            attributes: { 'data-footnote': id }
          }))
        } else {
          pushReplace(state, base + token.from, base + token.to, Decoration.replace({
            widget: new FootnoteRefWidget(number, id)
          }))
        }
      }

      // `^[an inline footnote]`. The aside is set as a marker rather than left
      // in the middle of the sentence, which is the whole reason to write one
      // — but only once the caret has left, because there is no editing text
      // that has been replaced by a number.
      INLINE_FOOTNOTE_RE.lastIndex = 0
      let inlineNote: RegExpExecArray | null
      while ((inlineNote = INLINE_FOOTNOTE_RE.exec(text)) !== null) {
        if (inCode(inlineNote.index)) continue
        const start = base + inlineNote.index
        const end = start + inlineNote[0].length
        const number = noteNumbers.get(start) ?? 1
        if (live) {
          pushMark(state, start, start + 2, Decoration.mark({ class: 'tok-mark' }))
          pushMark(state, start + 2, end - 1, Decoration.mark({ class: 'tok-footnote-text' }))
          pushMark(state, end - 1, end, Decoration.mark({ class: 'tok-mark' }))
        } else {
          pushReplace(
            state,
            start,
            end,
            Decoration.replace({ widget: new FootnoteWidget(number, inlineNote[1]) })
          )
        }
      }

      if (FOOTNOTE_DEF_RE.test(text)) {
        pushMark(state, base, line.to, Decoration.mark({ class: 'tok-footnote-def' }))
      }

      /*
       * `==highlight==`. Not part of CommonMark or GFM, so lezer does not know
       * it and it has to be matched here — but it is what every Obsidian vault
       * already uses, and the toolbar offers it.
       */
      HIGHLIGHT_RE.lastIndex = 0
      let highlight: RegExpExecArray | null
      while ((highlight = HIGHLIGHT_RE.exec(text)) !== null) {
        if (inCode(highlight.index)) continue
        const start = base + highlight.index
        const end = start + highlight[0].length
        pushMark(state, start + 2, end - 2, Decoration.mark({ class: 'tok-highlight' }))
        if (live) {
          pushMark(state, start, start + 2, Decoration.mark({ class: 'tok-mark' }))
          pushMark(state, end - 2, end, Decoration.mark({ class: 'tok-mark' }))
        } else {
          pushReplace(state, start, start + 2)
          pushReplace(state, end - 2, end)
        }
      }

      /*
       * The three tags markdown has no syntax for: `<u>`, `<sup>`, `<sub>`;
       * and `<b>`, `<i>` and `<s>`, where markdown's marks could not open.
       *
       * CommonMark left all three out on purpose and expects the HTML instead,
       * so the tag *is* the markdown here — it is what Obsidian, GitHub and
       * this app's own exporter understand. The tags are hidden until the caret
       * comes to the line, which is the same bargain every other marker makes.
       */
      /*
       * Coloured text and coloured highlights, `<span style="color:…">` and
       * `<mark style="background:…">`. The colour is read out of the document
       * and put back into a style attribute, so only a hex value is honoured —
       * see `safeColour`. Anything else is left showing as the tag it is.
       */
      for (const colour of COLOUR_MARKUP) {
        colour.re.lastIndex = 0
        let hit: RegExpExecArray | null
        while ((hit = colour.re.exec(text)) !== null) {
          const value = safeColour(hit[1])
          if (!value || inCode(hit.index)) continue
          const start = base + hit.index
          const end = start + hit[0].length
          const openLen = hit[0].indexOf('>') + 1
          const closeLen = colour.tag.length + 3
          pushMark(
            state,
            start + openLen,
            end - closeLen,
            Decoration.mark({
              class: colour.cls,
              attributes: { style: `${colour.property}: ${value}` }
            })
          )
          if (live) {
            pushMark(state, start, start + openLen, Decoration.mark({ class: 'tok-mark' }))
            pushMark(state, end - closeLen, end, Decoration.mark({ class: 'tok-mark' }))
          } else {
            pushReplace(state, start, start + openLen)
            pushReplace(state, end - closeLen, end)
          }
        }
      }

      for (const tag of TAG_MARKUP) {
        tag.re.lastIndex = 0
        let hit: RegExpExecArray | null
        while ((hit = tag.re.exec(text)) !== null) {
          if (inCode(hit.index)) continue
          const start = base + hit.index
          const end = start + hit[0].length
          const open = tag.name.length + 2
          const close = tag.name.length + 3
          pushMark(state, start + open, end - close, Decoration.mark({ class: tag.cls }))
          if (live) {
            pushMark(state, start, start + open, Decoration.mark({ class: 'tok-mark' }))
            pushMark(state, end - close, end, Decoration.mark({ class: 'tok-mark' }))
          } else {
            pushReplace(state, start, start + open)
            pushReplace(state, end - close, end)
          }
        }
      }

      /*
       * `%%comment%%`. Dimmed rather than hidden, and the `%%` themselves go
       * when the caret is elsewhere so the aside reads as an aside instead of
       * as punctuation. A `%%` inside a code span is not a comment. It does
       * not print: `markdownToHtml` drops asides on the way to HTML.
       */
      if (!commentLines.has(line.number)) {
        for (const [from, until] of inlineCommentSpans(text)) {
          const start = base + from
          const end = base + until
          pushMark(state, start + 2, end - 2, Decoration.mark({ class: 'tok-comment' }))
          if (live) {
            pushMark(state, start, start + 2, Decoration.mark({ class: 'tok-mark' }))
            pushMark(state, end - 2, end, Decoration.mark({ class: 'tok-mark' }))
          } else {
            pushReplace(state, start, start + 2)
            pushReplace(state, end - 2, end)
          }
        }
      }

      /*
       * `->` `<-` `^|` `v|` drawn as the arrows they picture. The pair itself
       * comes back the moment the caret lands on the line, and inside `code`
       * it never leaves — an arrow in a snippet is usually an operator.
       */
      if (!live) {
        ARROW_RE.lastIndex = 0
        let arrow: RegExpExecArray | null
        while ((arrow = ARROW_RE.exec(text)) !== null) {
          const glyph = ARROW_GLYPH[arrow[0]]
          if (!glyph) continue
          const at = arrow.index
          if (inCode(at)) continue
          pushReplace(
            state,
            base + at,
            base + at + arrow[0].length,
            Decoration.replace({ widget: new ArrowWidget(glyph) })
          )
        }
      }

      if (!live) {
        INLINE_MATH_RE.lastIndex = 0
        let math: RegExpExecArray | null
        while ((math = INLINE_MATH_RE.exec(text)) !== null) {
          // `$` inside a code span is a shell prompt or a variable, not maths.
          const at = math.index
          if (inCode(at)) continue
          pushReplace(
            state,
            base + at,
            base + at + math[0].length,
            Decoration.replace({ widget: formula(math[1], false) })
          )
        }
      }

      // Markdown images sharing a line with prose. One alone on its line is a
      // block figure, and the block layer has already claimed it.
      MD_IMAGE_RE.lastIndex = 0
      let image: RegExpExecArray | null
      while ((image = MD_IMAGE_RE.exec(text)) !== null) {
        if (live) break
        if (inCode(image.index)) continue
        const whole = image[0]
        pushReplace(
          state,
          base + image.index,
          base + image.index + whole.length,
          Decoration.replace({
            widget: embedWidget(parseEmbed(linkAddress(image[2]), image[1], noteFolder), attachments, false, handlers),
            block: false
          })
        )
      }

      WIKILINK_RE.lastIndex = 0
      let wl: RegExpExecArray | null
      while ((wl = WIKILINK_RE.exec(text)) !== null) {
        if (inCode(wl.index)) continue
        const start = base + wl.index
        const end = start + wl[0].length
        const isEmbed = Boolean(wl[1])
        const target = wl[2].trim()
        const label = (wl[3] ?? wl[2]).trim()

        if (live) {
          pushMark(
            state,
            start,
            end,
            Decoration.mark({
              class: isEmbed ? 'tok-wikilink tok-wikilink--embed' : 'tok-wikilink',
              attributes: { 'data-wikilink': target }
            })
          )
          continue
        }

        // An embed alone on its line is drawn by the block layer instead; what
        // reaches here sits mid-sentence and stays inline.
        if (isEmbed) {
          const widget = embedWidget(parseEmbed(target, wl[3]), attachments, false, handlers)
          pushReplace(state, start, end, Decoration.replace({ widget }))
          continue
        }

        // Hide the brackets and the alias pipe, keeping only the label.
        const labelStart = wl[3] ? start + wl[0].indexOf('|') + 1 : start + 2
        const labelEnd = labelStart + label.length
        pushReplace(state, start, labelStart)
        pushReplace(state, labelEnd, end)
        pushMark(
          state,
          labelStart,
          labelEnd,
          Decoration.mark({ class: 'tok-wikilink', attributes: { 'data-wikilink': target } })
        )
        // `Target#Second section` reads `Target › Second section`, as its card and the export say (decision 597).
        if (!wl[3]) {
          for (const { at, shown } of linkPartBreaks(label)) {
            const shownAs = shown ? Decoration.replace({ widget: new LinkPartBreak(shown) }) : HIDE
            pushReplace(state, labelStart + at, labelStart + at + 1, shownAs)
          }
        }
      }

      if (line.to >= doc.length) break
      line = doc.lineAt(line.to + 1)
    }
  }

  // ------------------- pass 2: the markdown tree from lezer -------------------

  // What pass 1 drew over, wikilinks above all, keeps its brackets hidden; pass 2's own hiding does not count here.
  const drawnFirst = [...state.replaced]
  const asTyped = (node: SyntaxNode): boolean =>
    typedAsIs(node, doc) && !drawnFirst.some((range) => node.from < range.to && node.to > range.from)

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter: (node) => {
        if (onlyClaimed(doc, claimed, node.from, node.to)) return false
        const name = node.name

        // An indented code block has no fence to announce it, so the line
        // layer never plates it — but it is still code, and the tree is where
        // it shows up. `CodeText` is the run inside a fence, harmless to mark
        // twice and cheaper than proving it was already covered.
        if (name === 'CodeBlock' || name === 'CodeText') {
          pushMark(state, node.from, node.to, Decoration.mark({ attributes: NO_SPELLCHECK }))
          return false
        }

        const heading = HEADING_CLASS[name]
        if (heading) {
          pushMark(state, node.from, node.to, Decoration.mark({ class: heading }))
          return
        }

        const inline = INLINE_CLASS[name]
        if (inline) {
          pushMark(
            state,
            node.from,
            node.to,
            Decoration.mark(
              name === 'InlineCode'
                ? { class: inline, attributes: NO_SPELLCHECK }
                : { class: inline }
            )
          )
          return
        }

        // A `---` under words is a setext heading's underline, not a rule (decision 490).
        if (name === 'HorizontalRule' && !isLive(node.from) && !underlines.has(doc.lineAt(node.from).number)) {
          pushReplace(state, node.from, node.to, Decoration.replace({ widget: new RuleWidget() }))
          return
        }

        if (name === 'URL' || name === 'Link') {
          if (name === 'Link' && !asTyped(node.node)) {
            // Its address, for a click to follow, as a wikilink's is; with none, clicking did nothing (decision 194).
            const address = node.node.getChild('URL')
            const attributes = address ? { 'data-href': doc.sliceString(address.from, address.to) } : undefined
            pushMark(state, node.from, node.to, Decoration.mark({ class: 'tok-link', attributes }))
            const part = addressPart(node.node, doc)
            if (part && !isLive(node.from)) pushReplace(state, part.from, part.to)
          }
          return
        }

        // `\*` is a plain star, so its backslash is markup, hidden as the rest is (decision 301).
        if (name === 'Escape') {
          if (!isLive(node.from)) pushReplace(state, node.from, node.from + 1)
          return false
        }

        if (MARK_NODES.has(name)) {
          if (name === 'LinkMark' && node.node.parent && asTyped(node.node.parent)) return
          // Quote marks keep their gutter feel via the line decoration instead.
          const line = doc.lineAt(node.from)
          if (isLive(node.from) && name === 'HeaderMark' && node.from === line.from) {
            // A heading's opening marks hang in the margin, so its words stay where they were (decision 123).
            const end = line.from + hiddenMarkEnd(line.text, 0, node.to - line.from)
            pushMark(state, node.from, end, Decoration.mark({ class: 'tok-mark tok-mark--hang' }))
          } else if (isLive(node.from)) {
            pushMark(state, node.from, node.to, Decoration.mark({ class: 'tok-mark' }))
          } else if (name === 'HeaderMark') {
            pushReplace(state, node.from, line.from + hiddenMarkEnd(line.text, node.from - line.from, node.to - line.from))
          } else if (name === 'QuoteMark' && fencesOf(doc).has(line.number)) {
            // In a code block in a quote the mark's own space goes with it, or the code sits a column in
            // (decision 664).
            pushReplace(state, node.from, node.to + (/[ \t]/.test(doc.sliceString(node.to, node.to + 1)) ? 1 : 0))
          } else {
            pushReplace(state, node.from, node.to)
          }
        }
      }
    })
  }

  return Decoration.set(state.ranges, true)
}

/**
 * The setext headings drawn as headings: those whose underline is finished, the caret off its line. While the caret
 * is on it, a `-` just typed under a paragraph would flicker the paragraph to heading size and back (decision 490).
 */
function drawnSetext(doc: Text, live: Set<number>): SetextHeading[] {
  return setextOf(doc).filter((heading) => !live.has(heading.underline + 1))
}

/** A drawn setext heading's words at its level, and its underline hidden unless the caret is in the heading. */
function setextMarks(doc: Text, live: Set<number>, shown: { from: number; to: number }, state: Collected): void {
  for (const { start, underline, level } of drawnSetext(doc, live)) {
    // Line numbers from 1: the words take start + 1 to underline, and the underline is underline + 1.
    if (underline + 1 < shown.from || start + 1 > shown.to) continue
    for (let n = start + 1; n <= underline; n++) {
      const line = doc.line(n)
      pushMark(state, line.from, line.to, Decoration.mark({ class: `tok-h${level}` }))
    }
    let editing = false
    for (let n = start + 1; n <= underline + 1; n++) editing ||= live.has(n)
    const rule = doc.line(underline + 1)
    if (!editing) pushReplace(state, rule.from, rule.to)
  }
}

/** Line-level decorations: quote bars, fenced-code plates, and fold twisties. */
function buildLineDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  const doc = view.state.doc
  const facts = factsOf(doc)
  // Only the lines drawn get classes: one off screen is never seen, and
  // classing every line read the whole note on every keystroke (decision 128).
  const drawn = linesIn(doc, [view.viewport])
  const lineClasses = new Map<number, string[]>()
  // Custom properties a line needs, as declarations to be joined. More than one
  // thing can want one — a list inside a callout wants both — so they collect
  // rather than overwrite.
  const lineStyles = new Map<number, string[]>()
  const addStyle = (lineNumber: number, declaration: string): void => {
    const existing = lineStyles.get(lineNumber) ?? []
    existing.push(declaration)
    lineStyles.set(lineNumber, existing)
  }
  const folded = view.state.field(foldedLines, false) ?? new Set<number>()

  const add = (lineNumber: number, cls: string): void => {
    const existing = lineClasses.get(lineNumber) ?? []
    existing.push(cls)
    lineClasses.set(lineNumber, existing)
  }

  // Leading YAML frontmatter is real data, not prose. It is dimmed and set in
  // mono so it reads as a property block under the title rather than as body
  // copy the reader has to skip past.
  const frontmatter = frontmatterEnd(doc)
  for (let n = drawn.from; n <= Math.min(frontmatter, drawn.to); n++) add(n, 'tok-line-fm')

  // The ``` and ~~~ marks are paired from the top of the note, or a code block
  // scrolled into view mid-fence would lose its plate.
  const marks = markedFences(doc)
  const live = caretLines(view.state)
  for (let n = drawn.from; n <= drawn.to; n++) {
    const fence = marks.get(n)
    if (fence && (fence.start === n || fence.end === n)) {
      add(n, 'tok-line-code')
      if (fence.start === n) add(n, 'tok-line-code-first')
      else {
        add(n, 'tok-line-code-last')
        if (!live.has(n)) add(n, 'tok-line-code-shut')
      }
      // A block in a quote keeps the quote's bar beside its fence lines too (decision 664).
      if (facts.is(n, QUOTE)) add(n, 'tok-line-quote')
      continue
    }
    if (fence) add(n, 'tok-line-code')
    if (facts.is(n, QUOTE)) add(n, 'tok-line-quote')
    if (facts.is(n, HEADING)) add(n, 'tok-line-heading')
    if (facts.is(n, CONFLICT)) add(n, 'tok-line-conflict')
    if (folded.has(n)) add(n, 'tok-line-folded')
  }

  for (const { start, underline } of drawnSetext(doc, caretLines(view.state))) {
    for (let n = Math.max(start + 1, drawn.from); n <= Math.min(underline, drawn.to); n++) add(n, 'tok-line-heading')
    // The hidden underline takes no room: left as a blank line, it doubled the gap under the heading (third audit,
    // editor 12). With the caret in the heading it shows, as `setextMarks` shows it.
    let editing = false
    for (let n = start + 1; n <= underline + 1; n++) editing ||= live.has(n)
    if (!editing && underline + 1 >= drawn.from && underline + 1 <= drawn.to) add(underline + 1, 'tok-line-setext-rule')
  }

  // A `%%` block: a run of lines that are in the file and not in the export.
  const comments = commentRanges(doc)
  for (let n = drawn.from; n <= drawn.to; n++) if (comments.has(n)) add(n, 'tok-line-comment')

  /*
   * Callouts: a blockquote opening with `> [!note]` becomes a tinted panel with
   * an icon, the way Notion's callout block reads. The whole run of `>` lines
   * belongs to the callout, so the first and last get the rounded corners and
   * the quote bar is suppressed for all of them.
   */
  /*
   * Callouts are painted shallowest first, so a nested one lands on top of the
   * panel holding it. Each line remembers which kind painted it last: that is
   * the run enclosing the next one, and it is what the inner panel's margins
   * are filled with — the strip either side of an inner callout has to be the
   * outer callout's own tint, or the inner one looks like it has broken out.
   */
  const paintedBy = new Map<number, string>()
  for (const run of calloutRuns(doc)) {
    if (run.end < drawn.from || run.start > drawn.to) continue
    for (let i = Math.max(run.start, drawn.from); i <= Math.min(run.end, drawn.to); i++) {
      const outer = paintedBy.get(i)
      const classes = lineClasses.get(i)
      if (classes) {
        const quote = classes.indexOf('tok-line-quote')
        if (quote !== -1) classes.splice(quote, 1)
        // The innermost callout is the one whose colour a line takes, so a
        // shallower run's tint comes off rather than fighting it in the
        // cascade — two `tok-callout-*` classes on one line resolve by
        // stylesheet order, which has nothing to do with which is inside which.
        for (let c = classes.length - 1; c >= 0; c--) {
          if (classes[c].startsWith('tok-callout-')) classes.splice(c, 1)
        }
      }
      add(i, 'tok-line-callout')
      add(i, `tok-callout-${run.kind}`)
      // Depth 1 is a callout in prose; anything deeper is one inside a quote or
      // inside another callout, and is inset so it reads as being held by it.
      if (run.depth > 1) {
        add(i, 'tok-line-callout--nested')
        if (outer) add(i, `tok-callout-under-${outer}`)
        // How many panels this one is inside, which is how far it insets. A
        // third level can only paint the strip beside it in one colour — its
        // parent's — so a very deep nest is drawn one shade short of exact.
        // Two is what people write; the alternative is a gradient per depth.
        addStyle(i, `--callout-nest: ${run.depth - 1}`)
      }
      paintedBy.set(i, run.kind)
    }
    if (run.start >= drawn.from) add(run.start, 'tok-line-callout-first')
    if (run.end <= drawn.to) add(run.end, 'tok-line-callout-last')
    if (run.start >= drawn.from && folded.has(run.start) && run.end > run.start) add(run.start, 'tok-line-callout--collapsed')
  }

  /*
   * Lists, laid out on a grid.
   *
   * Two things come from the depth. The item hangs from a fixed column rather
   * than from however many spaces were typed, so a list indented two spaces and
   * one indented four look identical on the page. And the line is given a
   * hanging indent, so an item that wraps continues under its own text instead
   * of running back to the margin underneath its bullet — the single thing that
   * most makes a long list read as a list.
   *
   * Both stand down when the marker itself is revealed, and only then: a
   * hanging indent measured for a bullet that is not being drawn would put the
   * text in the wrong place.
   */
  const lists = listGeometry(doc, PROSE_INDENT_WIDTH, (n) => n <= frontmatter || marks.has(n), drawn)
  const shown = revealing(view.state)
  const rawPrefix = shown.focused ? revealedPrefixes(shown.selection, doc, lists) : new Set<number>()
  for (const [lineNumber, item] of lists) {
    add(lineNumber, 'tok-line-list')
    if (!rawPrefix.has(lineNumber)) add(lineNumber, 'tok-line-list--tidy')
    addStyle(lineNumber, `--list-depth: ${item.depth}`)
  }

  for (const [lineNumber, classes] of [...lineClasses.entries()].sort((a, b) => a[0] - b[0])) {
    const line = doc.line(lineNumber)
    // A fenced block is code all the way down, so the whole line opts out of
    // spellchecking rather than each token inside it. Frontmatter goes the same
    // way: a red line under a YAML key is noise, not a typo worth reporting.
    const prose = !classes.includes('tok-line-code') && !classes.includes('tok-line-fm')
    const style = lineStyles.get(lineNumber)?.join('; ')
    const attributes = prose
      ? style
        ? { style }
        : undefined
      : style
        ? { ...NO_SPELLCHECK, style }
        : NO_SPELLCHECK
    builder.add(
      line.from,
      line.from,
      Decoration.line({ class: classes.join(' '), attributes })
    )
  }

  return builder.finish()
}

/**
 * Fold leading YAML frontmatter down to a row of property names.
 *
 * This has to live in a state field rather than the view plugin: CodeMirror
 * rejects block-level decorations supplied by plugins, because they change line
 * layout and the viewport measurement would not survive it.
 */
function computeFrontmatterFold(state: EditorState): DecorationSet {
  const doc = state.doc
  if (doc.lines < 2 || doc.line(1).text.trim() !== '---') return Decoration.none

  let closing = 0
  for (let n = 2; n <= doc.lines; n++) {
    if (doc.line(n).text.trim() === '---') {
      closing = n
      break
    }
  }
  if (closing === 0) return Decoration.none

  const from = doc.line(1).from
  const to = doc.line(closing).to
  // Editing inside the block unfolds it.
  const shown = revealing(state)
  if (shown.focused && shown.selection.ranges.some((r) => r.from <= to && r.to >= from)) return Decoration.none
  // As does a comparison changing it (decision 165).
  const compared = comparedLines(state)
  for (let n = 1; n <= closing; n++) if (compared.has(n)) return Decoration.none

  const keys: string[] = []
  for (let n = 2; n < closing; n++) {
    const m = /^\s*([A-Za-z0-9_-]+)\s*:/.exec(doc.line(n).text)
    if (m) keys.push(m[1])
  }

  return Decoration.set([
    Decoration.replace({ widget: new PropsWidget(keys, problemsBetween(state, from, to)), block: true }).range(from, to)
  ])
}

const frontmatterFold = StateField.define<DecorationSet>({
  create: (state) => computeFrontmatterFold(state),
  update: (value, tr) =>
    tr.docChanged || tr.selection || changesReveal(tr) || problemsChanged(tr) ? computeFrontmatterFold(tr.state) : value,
  provide: (field) => EditorView.decorations.from(field)
})

/**
 * The collapse twisty, shown on hover in the margin beside foldable lines.
 *
 * A list item with children gets one as well as a heading. The machinery was
 * already there — `sectionEnd` has always known what an item owns, and
 * Ctrl/Cmd Shift H has always folded one — but with nothing drawn, the only way
 * to find out that a list could collapse was to try it.
 */
function buildFoldHandles(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  const folded = view.state.field(foldedLines, false) ?? new Set<number>()
  const doc = view.state.doc
  const fenceInfo = fencesOf(doc)
  const frontmatter = frontmatterEnd(doc)

  for (const { from, to } of view.visibleRanges) {
    let line = doc.lineAt(from)
    while (line.from <= to) {
      const fence = fenceInfo.get(line.number)
      const heading = /^ {0,3}#{1,6}\s/.test(line.text) && !fence
      const callout = CALLOUT_OPEN_RE.test(line.text)
      const block = fence !== undefined && fence.start === line.number
      // Depth is not needed here, only whether the line opens an item at all —
      // and a `- flag` in a shell script or a YAML key is not one.
      const item =
        LIST_LINE_RE.test(line.text) && !fenceInfo.has(line.number) && line.number > frontmatter
      if ((heading || item || callout || block) && isFoldable(view.state, line.number)) {
        builder.add(
          line.from,
          line.from,
          Decoration.widget({
            widget: new FoldWidget(folded.has(line.number), block ? 'block' : heading || callout ? 'section' : 'item'),
            side: -1
          })
        )
      }
      if (line.to >= doc.length) break
      line = doc.lineAt(line.to + 1)
    }
  }
  return builder.finish()
}

// ------------------------------------------------------- cursor navigation

interface BlockSpan {
  from: number
  to: number
  fromLine: number
  toLine: number
  table: boolean
}

/** Every whole-line region currently standing in for the markdown beneath it. */
function blockSpans(state: EditorState, layer: StateField<BlockLayer>): BlockSpan[] {
  const doc = state.doc
  const spans: BlockSpan[] = state.field(layer).regions.map((region) => ({
    from: doc.line(region.fromLine).from,
    to: doc.line(region.toLine).to,
    fromLine: region.fromLine,
    toLine: region.toLine,
    table: region.table
  }))

  // Folded frontmatter is a block widget too, and it is why the caret could not
  // reach the top of any note that has any. A hidden title is the same.
  for (const folded of [state.field(frontmatterFold), state.field(titleFold)]) {
    for (const iter = folded.iter(); iter.value; iter.next()) {
      spans.push({
        from: iter.from,
        to: iter.to,
        fromLine: doc.lineAt(iter.from).number,
        toLine: doc.lineAt(iter.to).number,
        table: false
      })
    }
  }

  return spans.sort((a, b) => a.from - b.from)
}

function moveCaret(view: EditorView, pos: number): boolean {
  view.dispatch({
    selection: EditorSelection.cursor(pos),
    scrollIntoView: true,
    userEvent: 'select'
  })
  return true
}

/**
 * A table is edited in its cells, never on its lines, so arrowing into one puts
 * the focus in a cell rather than dropping the caret behind the widget where it
 * would be invisible. Entering from above lands in the header, from below in the
 * last row.
 */
function focusTableCell(view: EditorView, span: BlockSpan, forward: boolean): boolean {
  const table = view.contentDOM.querySelector(`.cm-table[data-line="${span.fromLine}"]`)
  if (!table) return false
  const column = table.querySelectorAll<HTMLElement>('.cm-table__cell[data-col="0"]')
  const cell = forward ? column[0] : column[column.length - 1]
  if (!cell) return false
  focusCell(cell)
  return true
}

/**
 * Vertical motion across block widgets.
 *
 * `posAtCoords` deliberately steps *over* any block that is not text: given a y
 * that lands in one, it walks half a line at a time until it finds a block it
 * can put a caret in. That is right for a page break and wrong for everything
 * Stone draws — a table, a diagram, a display equation, a folded frontmatter
 * block are all things the user pressed Down to get *into*, and they were being
 * jumped clean over.
 *
 * So the move is computed first, without dispatching it, and if it cleared a
 * block on the way the caret goes to that block instead. Landing on a fenced
 * block's line is what reveals its source, so the second press carries on
 * through the markdown the first one exposed.
 */
function blockAwareMove(layer: StateField<BlockLayer>, forward: boolean): Command {
  return (view) => {
    const range = view.state.selection.main
    if (!range.empty) return false

    const spans = blockSpans(view.state, layer)
    if (spans.length === 0) return false

    const doc = view.state.doc
    const head = range.head

    // Already parked on a block: leave by the line beyond it, rather than by
    // coordinates that sit somewhere inside a widget.
    const inside = spans.find((span) => head >= span.from && head <= span.to)
    if (inside) {
      const line = forward ? inside.toLine + 1 : inside.fromLine - 1
      if (line < 1 || line > doc.lines) return false
      return moveCaret(view, doc.line(line).from)
    }

    const target = view.moveVertically(range, forward).head
    if (target === head) return false

    const lo = Math.min(head, target)
    const hi = Math.max(head, target)
    const cleared = spans.filter((span) => span.from >= lo && span.to <= hi)
    if (cleared.length === 0) return false

    // The nearest one in the direction of travel; a single press should never
    // cross two blocks.
    const span = forward ? cleared[0] : cleared[cleared.length - 1]
    if (span.table && focusTableCell(view, span, forward)) return true
    return moveCaret(view, doc.line(forward ? span.fromLine : span.toLine).from)
  }
}

/** Up or Down onto a code block's opening fence, drawn as its header, keeps the caret's column (`lib/fence-landing`). */
function keepColumnOntoFence(forward: boolean): Command {
  return (view) => {
    const range = view.state.selection.main
    if (!range.empty) return false
    const headers = new Set<number>()
    for (const fence of fencesOf(view.state.doc).regions) {
      if (fence.end > fence.start && isPlainCode(fence.lang)) headers.add(fence.start)
    }
    const landed = stepOntoFence(view.state.doc, range.head, view.moveVertically(range, forward).head, headers)
    return landed === null ? false : moveCaret(view, landed)
  }
}

/** A fold toggle arrives as an effect, not a doc change, so watch for both. */
function hasEffects(update: ViewUpdate): boolean {
  return update.transactions.some((tr) => tr.effects.length > 0)
}

/** A picture or document changed on disk, for its embeds to be drawn anew (decision 460). */
function hasFilesChanged(tr: Transaction): boolean {
  return tr.effects.some((effect) => effect.is(filesChanged))
}

export function livePreview(handlers: LivePreviewHandlers) {
  /*
   * Block-level replacements live in a state field, not in the view plugin
   * below. CodeMirror refuses block decorations — and any decoration crossing a
   * line break — from a plugin, and enforces it by throwing, which takes the
   * whole plugin down with it. The field is per-editor because it closes over
   * these handlers.
   */
  const blockLayer = StateField.define<BlockLayer>({
    create: (state) => buildBlockLayer(state, handlers),
    // Reconfigured too: a note resumed under a new path keeps this field, and its run bars named the old path (decision 169).
    update: (value, tr) =>
      tr.docChanged || tr.selection || tr.reconfigured || changesReveal(tr) || hasFilesChanged(tr)
        ? buildBlockLayer(tr.state, handlers)
        : value,
    provide: (field) => EditorView.decorations.from(field, (layer) => layer.set)
  })

  const marks = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, handlers, view.state.field(blockLayer).claimed)
      }

      update(update: ViewUpdate): void {
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.selectionSet ||
          update.focusChanged ||
          update.transactions.some(changesReveal) ||
          update.transactions.some(hasFilesChanged) ||
          // In a long note the parser is still catching up on what was jumped
          // to, and the markup it has not reached yet would otherwise stay raw.
          syntaxTree(update.state) !== syntaxTree(update.startState)
        ) {
          this.decorations = buildDecorations(
            update.view,
            handlers,
            update.state.field(blockLayer).claimed
          )
        }
      }
    },
    { decorations: (plugin) => plugin.decorations }
  )

  const lines = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = buildLineDecorations(view)
      }

      update(update: ViewUpdate): void {
        // Selection too: a list line drops its grid while the caret is on it.
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.selectionSet ||
          hasEffects(update)
        ) {
          this.decorations = buildLineDecorations(update.view)
        }
      }
    },
    { decorations: (plugin) => plugin.decorations }
  )

  const handles = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = buildFoldHandles(view)
      }

      update(update: ViewUpdate): void {
        if (update.docChanged || update.viewportChanged || hasEffects(update)) {
          this.decorations = buildFoldHandles(update.view)
        }
      }
    },
    { decorations: (plugin) => plugin.decorations }
  )

  let hoverTimer: ReturnType<typeof setTimeout> | null = null

  const events = EditorView.domEventHandlers({
    mousedown(event, view) {
      // A press is not resting on a link: a card waiting to come up would come up after the click had followed it.
      if (hoverTimer) clearTimeout(hoverTimer)
      handlers.onHoverEnd?.()
      const target = event.target as HTMLElement | null
      if (!target) return false

      const fold = target.closest('.cm-fold')
      if (fold) {
        event.preventDefault()
        const pos = view.posAtDOM(fold)
        const line = view.state.doc.lineAt(pos)
        view.dispatch({ effects: toggleFold.of(line.number) })
        return true
      }

      const collapsed = target.closest('.cm-collapsed')
      if (collapsed) {
        event.preventDefault()
        const pos = view.posAtDOM(collapsed)
        const line = view.state.doc.lineAt(pos)
        view.dispatch({ effects: toggleFold.of(line.number) })
        return true
      }

      const box = target.closest('.cm-checkbox')
      // Only the main button ticks: a right-click, or a ⌃-click on the Mac, ticked the box and opened no menu (third
      // audit, editor 18).
      if (box && event.button === 0 && !(IS_MAC && event.ctrlKey)) {
        event.preventDefault()
        const pos = view.posAtDOM(box)
        const line = view.state.doc.lineAt(pos)
        const task = parseTaskLine(line.text, '', 0)
        if (!task) return false
        const next = clickedStatus(task.status, event.altKey)
        view.dispatch({
          changes: { from: line.from, to: line.to, insert: linesWithStatus(line.text, next).join('\n') }
        })
        return true
      }

      const props = target.closest('.cm-props')
      if (props) {
        event.preventDefault()
        // Put the caret just inside the block, which unfolds it.
        const pos = view.posAtDOM(props)
        const line = view.state.doc.lineAt(pos)
        const target_ = Math.min(line.to + 1, view.state.doc.length)
        view.dispatch({ selection: { anchor: target_ }, scrollIntoView: true })
        view.focus()
        return true
      }

      const footnote = target.closest('[data-footnote]') as HTMLElement | null
      if (footnote) {
        event.preventDefault()
        const id = footnote.dataset.footnote!
        for (let n = 1; n <= view.state.doc.lines; n++) {
          const line = view.state.doc.line(n)
          if (line.text.startsWith(`[^${id}]:`)) {
            view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true })
            view.focus()
            return true
          }
        }
        return true
      }

      const wikilink = target.closest('[data-wikilink]') as HTMLElement | null
      if (wikilink) {
        event.preventDefault()
        handlers.onOpenWikilink(wikilink.dataset.wikilink!, linkOpenFor(event, IS_MAC))
        return true
      }

      const url = target.closest('[data-url]') as HTMLElement | null
      if (url) {
        event.preventDefault()
        handlers.onOpenUrl(url.dataset.url!)
        return true
      }

      const href = target.closest('[data-href]') as HTMLElement | null
      if (href) {
        event.preventDefault()
        handlers.onOpenHref(href.dataset.href!, linkOpenFor(event, IS_MAC))
        return true
      }

      const tag = target.closest('[data-tag]') as HTMLElement | null
      if (tag) {
        event.preventDefault()
        handlers.onSelectTag(tag.dataset.tag!)
        return true
      }

      return false
    },

    /**
     * Hover preview. The delay is what separates "I am pointing at this" from
     * "my pointer crossed this on the way somewhere else".
     */
    mouseover(event) {
      if (!handlers.onHoverLink) return false
      const target = (event.target as HTMLElement | null)?.closest(HOVERED_LINK) as HTMLElement | null
      if (!target) return false
      if (hoverTimer) clearTimeout(hoverTimer)
      hoverTimer = setTimeout(() => {
        // A link redrawn meanwhile has no place on screen, and its card would sit in the window's corner.
        if (!target.isConnected) return
        const rect = target.getBoundingClientRect()
        const { wikilink, href } = target.dataset
        if (wikilink !== undefined) handlers.onHoverLink?.(wikilink, rect)
        else handlers.onHoverHref?.(href!, rect)
      }, 320)
      return false
    },

    mouseout(event) {
      const target = (event.target as HTMLElement | null)?.closest(HOVERED_LINK)
      if (!target) return false
      if (hoverTimer) clearTimeout(hoverTimer)
      handlers.onHoverEnd?.()
      return false
    }
  })

  return [
    // First, so every field after it that asks about fences or lines finds this version's index already made.
    fenceField,
    fenceIdField,
    lineFactsField,
    editorFocus,
    revealHold,
    holdRevealWhileClicking,
    EditorView.focusChangeEffect.of((_, focusing) => setEditorFocus.of(focusing)),
    tableSource,
    foldedLines,
    foldDecorations,
    frontmatterFold,
    titleFold,
    blockLayer,
    marks,
    lines,
    fileRefresh,
    handles,
    events,
    // A collapsed section is a replacement spanning line breaks. Without this
    // the caret walks into the hidden text and disappears.
    EditorView.atomicRanges.of((view) => view.state.field(foldDecorations)),
    // Above the default keymap, below vim's — a vim user's `j` and `k` are
    // their own business.
    Prec.high(
      keymap.of([
        { key: 'ArrowDown', run: keepColumnOntoFence(true) },
        { key: 'ArrowUp', run: keepColumnOntoFence(false) },
        { key: 'ArrowDown', run: blockAwareMove(blockLayer, true) },
        { key: 'ArrowUp', run: blockAwareMove(blockLayer, false) },
        { key: 'Shift-Enter', run: finishFigureAtCursor }
      ])
    )
  ]
}
