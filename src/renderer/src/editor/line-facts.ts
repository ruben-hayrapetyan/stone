import { inlineCodePattern } from '@shared/visible-text'
import { StateField, type ChangeSet, type Text } from '@codemirror/state'
import { TABLE_ROW_RE, TABLE_RULE_RE, tableLine } from '@shared/table-model'
import { fencesOf } from './fence-index'
import { closesFence, fenceOpening, type FenceOpening } from '@shared/fences'
import { UNDERLINE as UNDERLINE_RE, setextHeadings, type SetextHeading } from '@shared/setext'

/**
 * What kind of line each line of a note is, for the passes that read every
 * line on every keystroke (decision 128). One index per version of the note,
 * built from the last by rereading only the lines an edit touched; the passes
 * then walk an array of numbers instead of the text.
 */

/** `%%` alone on a line, opening or closing a comment that spans lines. */
export const COMMENT_FENCE_RE = /^\s*%%\s*$/
/**
 * A callout opener: `> [!note]`, with the fold marker and title Obsidian
 * writes, and any number of `>` in front of it so a callout can sit inside a
 * quote or inside another callout.
 */
// A type may hold a hyphen, as Obsidian's custom callouts do; `\w` alone left `[!my-tip]` a plain quote (decision 324).
export const CALLOUT_OPEN_RE = /^(\s*(?:>[ \t]*)+)\[!([\w-]+)\]([-+])?[ \t]?/
/** The `>` prefix of a quoted line, however deep. */
const QUOTE_PREFIX_RE = /^(\s*(?:>[ \t]*)+)/
/**
 * `^[the note itself, right here]`.
 *
 * The form that does not make you go and invent an identifier, keep it unique,
 * and maintain a list at the bottom of the file — which is why it is the one
 * people actually use. Drawn as a numbered marker with the text on hover, and
 * the numbering runs in document order over the whole note. It follows a word
 * directly, `First^[one]`, as the export and Pandoc read it (decision 219).
 */
export const INLINE_FOOTNOTE_RE = /(?<!\\)\^\[([^\]\n]+)\]/g

/** Where each `code span` on a line starts and ends: what is inside one is drawn and counted as typed (decision 218). */
export function inlineCodeSpans(text: string): Array<[number, number]> {
  return [...text.matchAll(inlineCodePattern())].map((m) => [m.index, m.index + m[0].length])
}

/**
 * Where each `%%aside%%` on a line sits, read once its code spans are blanked, so a `%%` inside code neither opens an
 * aside nor closes one. Skipping a match that merely started in code lost the aside after it (decision 236).
 */
export function inlineCommentSpans(text: string): Array<[number, number]> {
  const prose = text.replace(inlineCodePattern(), (span) => ' '.repeat(span.length))
  return [...prose.matchAll(/%%[\s\S]*?%%/g)].map((m) => [m.index, m.index + m[0].length])
}

/** Either kind of footnote, read in one pass as the export reads them: `^[inline]`, or `[^id]` with the id. */
const FOOTNOTE_MARK_RE = /(?<!\\)\^\[[^\]\n]+\]|\[\^([^\]]+)\]/g
/** A line that may hold a reference, which has to be read for its id to be numbered. */
const MAY_REFER_RE = /\[\^[^\]]+\]/

/**
 * Each footnote on a line, leaving out any inside a code span, which the editor does not draw. `id` is null for an
 * inline one; `label` marks a definition's own `[^id]:`, which numbers its id but is not drawn as a number.
 */
function footnoteMarks(text: string): { at: number; id: string | null; label: boolean }[] {
  if (!text.includes('^')) return []
  const code = inlineCodeSpans(text)
  const marks: { at: number; id: string | null; label: boolean }[] = []
  for (const hit of text.matchAll(FOOTNOTE_MARK_RE)) {
    const at = hit.index
    if (code.some(([from, until]) => at >= from && at < until)) continue
    const label = at === 0 && text[hit[0].length] === ':'
    marks.push({ at, id: hit[1] === undefined ? null : hit[1].trim(), label })
  }
  return marks
}
/** `$$E = mc^2$$` alone on its line, once trimmed. */
export const MATH_ALONE_RE = /^\$\$(?!\s*$)([\s\S]+?)\$\$$/
/** A line the handles, line classes and run bars count as opening or closing code, in a quote too (decision 664). */
export const FENCE_MARK_RE = /^[ \t]*(?:>[ \t]*)*(```|~~~)/
/** A line Git writes around a conflict: `<<<<<<< HEAD`, `||||||| base`, `=======`, `>>>>>>> origin/main`. */
export const CONFLICT_MARKER_RE = /^(?:[<>|]{7}(?: .*)?|={7})$/

export const HEADING = 1
export const QUOTE = 2
export const COMMENT_FENCE = 4
export const CALLOUT = 8
export const TABLE_ROW = 16
export const TABLE_RULE = 32
export const MATH_ALONE = 64
export const EMBED = 128
export const FENCE_MARK = 256
export const CONFLICT = 512
export const FOOTNOTE_REF = 1024
/** A line of `=` or `-` alone, which could underline a setext heading. */
export const UNDERLINE = 2048

/** How many `>` a line opens with. 0 for a line that is not quoted, or is Git's `>>>>>>> origin/main`. */
export function quoteDepth(text: string): number {
  if (CONFLICT_MARKER_RE.test(text)) return 0
  const prefix = QUOTE_PREFIX_RE.exec(text)
  return prefix ? prefix[1].split('>').length - 1 : 0
}

function footnotesIn(text: string): number {
  return footnoteMarks(text).filter((mark) => mark.id === null).length
}

function flagsOf(text: string): number {
  // Git's `=======` underlines the words above it all the same, as markdown reads it.
  const underline = UNDERLINE_RE.test(text) ? UNDERLINE : 0
  // As markdown the `>>>>>>>` line was a quote, which hid the conflict (decision 172).
  if (CONFLICT_MARKER_RE.test(text)) return CONFLICT | underline
  const trimmed = text.trim()
  let flags = underline
  if (/^ {0,3}#{1,6}\s/.test(text)) flags |= HEADING
  if (/^\s*>/.test(text)) flags |= QUOTE
  if (COMMENT_FENCE_RE.test(text)) flags |= COMMENT_FENCE
  if (CALLOUT_OPEN_RE.test(text)) flags |= CALLOUT
  // Past its quote marks, so a table in a quote or a callout is one (third audit, editor 6).
  const { row } = tableLine(text)
  if (TABLE_ROW_RE.test(row)) flags |= TABLE_ROW
  if (TABLE_RULE_RE.test(row)) flags |= TABLE_RULE
  if (MATH_ALONE_RE.test(trimmed)) flags |= MATH_ALONE
  if (trimmed.startsWith('![')) flags |= EMBED
  if (FENCE_MARK_RE.test(text)) flags |= FENCE_MARK
  if (MAY_REFER_RE.test(text)) flags |= FOOTNOTE_REF
  return flags
}

/** The facts of one version of a note, line 1 at index 0. */
export class LineFacts {
  constructor(
    private readonly flags: Uint16Array,
    private readonly depths: Uint32Array,
    private readonly notes: Uint32Array
  ) {}

  get lines(): number {
    return this.flags.length
  }

  is(n: number, flag: number): boolean {
    return (this.flags[n - 1] & flag) !== 0
  }

  /** Whether any line has the fact. */
  some(flag: number): boolean {
    return this.flags.some((flags) => (flags & flag) !== 0)
  }

  quoteDepth(n: number): number {
    return this.depths[n - 1]
  }

  /** How many inline footnotes the line holds. */
  footnotes(n: number): number {
    return this.notes[n - 1]
  }

  /** The facts with lines `[from, to]` of `doc` read afresh and the rest taken from these, `shift` lines on past `to`. */
  rebuilt(doc: Text, from: number, to: number, shift: number): LineFacts {
    const flags = new Uint16Array(doc.lines)
    const depths = new Uint32Array(doc.lines)
    const notes = new Uint32Array(doc.lines)
    for (const [mine, theirs] of [[flags, this.flags], [depths, this.depths], [notes, this.notes]] as const) {
      mine.set(theirs.subarray(0, from - 1))
      mine.set(theirs.subarray(to - shift), to)
    }
    for (let n = from; n <= to; n++) {
      const text = doc.line(n).text
      flags[n - 1] = flagsOf(text)
      depths[n - 1] = quoteDepth(text)
      notes[n - 1] = footnotesIn(text)
    }
    return new LineFacts(flags, depths, notes)
  }
}

export function scanLineFacts(doc: Text): LineFacts {
  const flags = new Uint16Array(doc.lines)
  const depths = new Uint32Array(doc.lines)
  const notes = new Uint32Array(doc.lines)
  let i = 0
  for (const iter = doc.iterLines(); !iter.next().done; i++) {
    flags[i] = flagsOf(iter.value)
    depths[i] = quoteDepth(iter.value)
    notes[i] = footnotesIn(iter.value)
  }
  return new LineFacts(flags, depths, notes)
}

/** The facts after an edit: the lines from its first change to its last are read again, the rest moved. */
export function updateLineFacts(old: LineFacts, doc: Text, changes: ChangeSet): LineFacts {
  if (changes.empty) return old
  let editFrom = -1
  let editTo = 0
  changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
    if (editFrom < 0) editFrom = fromB
    editTo = toB
  })
  return old.rebuilt(doc, doc.lineAt(editFrom).number, doc.lineAt(editTo).number, doc.lines - old.lines)
}

const known = new WeakMap<Text, LineFacts>()

/** The facts of this version of a note: the ones the editor kept up, or a fresh scan. */
export function factsOf(doc: Text): LineFacts {
  let facts = known.get(doc)
  if (facts === undefined) {
    facts = scanLineFacts(doc)
    known.set(doc, facts)
  }
  return facts
}

export const lineFactsField = StateField.define<LineFacts>({
  create: (state) => factsOf(state.doc),
  update: (facts, tr) => {
    if (!tr.docChanged) return facts
    const next = updateLineFacts(facts, tr.state.doc, tr.changes)
    known.set(tr.state.doc, next)
    return next
  }
})

/** Something worked out from a version's facts once, for every pass that asks. */
function perVersion<T>(work: (doc: Text) => T): (doc: Text) => T {
  const answers = new WeakMap<Text, T>()
  return (doc) => {
    let answer = answers.get(doc)
    if (answer === undefined) {
      answer = work(doc)
      answers.set(doc, answer)
    }
    return answer
  }
}

export interface LineRange {
  start: number
  /** 0 while the range is still open at the end of the note. */
  end: number
}

/** Ranges of lines in order, asked about by line. */
class Ranges {
  constructor(readonly ranges: readonly LineRange[]) {}

  /** The range holding line `n`, its first and last lines included. */
  get(n: number): LineRange | undefined {
    let low = 0
    let high = this.ranges.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (this.ranges[middle].start <= n) low = middle + 1
      else high = middle
    }
    const range = this.ranges[low - 1]
    return range !== undefined && (range.end === 0 || n <= range.end) ? range : undefined
  }

  has(n: number): boolean {
    return this.get(n) !== undefined
  }

  /** Whether line `n` comes after a range's opening line, up to its closing one. */
  inside(n: number): boolean {
    const range = this.get(n)
    return range !== undefined && range.start !== n
  }
}

/** Ranges opened and closed in turn by lines with `flag`, skipping those `skip` rules out. */
function pairs(facts: LineFacts, flag: number, skip: (n: number) => boolean): LineRange[] {
  const ranges: LineRange[] = []
  let open = 0
  for (let n = 1; n <= facts.lines; n++) {
    if (!facts.is(n, flag) || skip(n)) continue
    if (open === 0) open = n
    else {
      ranges.push({ start: open, end: n })
      open = 0
    }
  }
  if (open !== 0) ranges.push({ start: open, end: 0 })
  return ranges
}

/**
 * The fence lines paired as the markdown parser pairs them, each block closed
 * by its own mark at least as long, for the drag handles, the code lines'
 * plates and the run bars. Pairing them in order whatever the mark ended a
 * `~~~` block at a ``` line inside it (decision 239). An unpaired opening runs
 * to the end of the note.
 */
export const markedFences = perVersion((doc) => new Ranges(fencePairs(doc, factsOf(doc))))

function fencePairs(doc: Text, facts: LineFacts): LineRange[] {
  const ranges: LineRange[] = []
  let open: { start: number; fence: FenceOpening } | null = null
  for (let n = 1; n <= facts.lines; n++) {
    if (!facts.is(n, FENCE_MARK)) continue
    const text = doc.line(n).text
    if (open === null) {
      const fence = fenceOpening(text)
      if (fence) open = { start: n, fence }
    } else if (closesFence(text, open.fence)) {
      ranges.push({ start: open.start, end: n })
      open = null
    }
  }
  if (open !== null) ranges.push({ start: open.start, end: 0 })
  return ranges
}

/**
 * The lines of each `%%` … `%%` comment block, the two `%%` included. A `%%`
 * inside a code fence is content (a Jinja template, an Erlang macro), so it
 * opens and closes nothing. An unclosed block runs to the end of the note,
 * which is what the writer sees in Obsidian and what the exporter drops.
 */
/**
 * The note's setext headings, their lines from 0 (decision 490). A note with no line that could underline one has
 * none, and is not read for them: 8 ms a key in 60,000 lines (decision 656).
 */
export const setextOf = perVersion((doc): SetextHeading[] =>
  factsOf(doc).some(UNDERLINE) ? setextHeadings(doc.toJSON()) : []
)

export const commentRanges = perVersion((doc) => {
  const fences = fencesOf(doc)
  const ranges = pairs(factsOf(doc), COMMENT_FENCE, (n) => fences.has(n)).map((range) => ({
    start: range.start,
    end: range.end === 0 ? doc.lines : range.end
  }))
  return new Ranges(ranges)
})

export interface CalloutRun {
  /** The line carrying `[!kind]`. */
  start: number
  /** The last line the callout owns. */
  end: number
  kind: string
  /** How many `>` deep the opener sits. 1 is a callout in ordinary prose. */
  depth: number
  /** `-` opens collapsed, `+` opens expanded, `` is not foldable at all. */
  fold: '' | '-' | '+'
}

/**
 * Every callout in the note, in the order they open, so one inside another
 * comes after it and a line both cover takes the inner one's colour, painted
 * last. A run ends at the first line not quoted at least as deeply as its
 * opener, which is what lets `> > [!warning]` be a panel inside a panel and
 * still end where the inner quoting stops.
 */
export const calloutRuns = perVersion((doc): CalloutRun[] => {
  const facts = factsOf(doc)
  const runs: CalloutRun[] = []
  for (let n = 1; n <= facts.lines; n++) {
    if (!facts.is(n, CALLOUT)) continue
    const opener = CALLOUT_OPEN_RE.exec(doc.line(n).text)!
    const depth = facts.quoteDepth(n)
    let end = n
    while (end < facts.lines && facts.quoteDepth(end + 1) >= depth) end++
    runs.push({ start: n, end, kind: opener[2].toLowerCase(), depth, fold: (opener[3] as '-' | '+' | undefined) ?? '' })
  }
  return runs
})

/**
 * What number each footnote on lines `from` to `to` is, keyed by where it starts. Counted from the top of the note,
 * since a footnote's number is its place in the note, but of the lines above only those with a reference are read.
 *
 * References and inline footnotes share one numbering, a reference written again keeping its first number, as the
 * export numbers them; counting the inline ones alone drew `[^1]` and `^[text]` both as 1 (third audit, editor 13).
 */
export function footnoteNumbers(doc: Text, from: number, to: number): Map<number, number> {
  const facts = factsOf(doc)
  const fences = fencesOf(doc)
  const ids = new Map<string, number>()
  let next = 1
  const numberOf = (id: string | null): number => {
    if (id === null) return next++
    if (!ids.has(id)) ids.set(id, next++)
    return ids.get(id)!
  }
  const numbers = new Map<number, number>()
  for (let n = 1; n <= to; n++) {
    if (fences.has(n)) continue
    if (n < from && !facts.is(n, FOOTNOTE_REF)) {
      next += facts.footnotes(n)
      continue
    }
    if (facts.footnotes(n) === 0 && !facts.is(n, FOOTNOTE_REF)) continue
    const line = doc.line(n)
    for (const mark of footnoteMarks(line.text)) {
      const number = numberOf(mark.id)
      if (n >= from && !mark.label) numbers.set(line.from + mark.at, number)
    }
  }
  return numbers
}
