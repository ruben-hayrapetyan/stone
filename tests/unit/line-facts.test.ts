import fc from 'fast-check'
import { EditorState, Text } from '@codemirror/state'
import { describe, expect, it, vi } from 'vitest'
import {
  CALLOUT,
  COMMENT_FENCE,
  CONFLICT,
  EMBED,
  FENCE_MARK,
  HEADING,
  MATH_ALONE,
  QUOTE,
  TABLE_ROW,
  TABLE_RULE,
  UNDERLINE,
  calloutRuns,
  commentRanges,
  factsOf,
  footnoteNumbers,
  inlineCodeSpans,
  inlineCommentSpans,
  lineFactsField,
  markedFences,
  scanLineFacts,
  setextOf,
  updateLineFacts,
  type LineFacts
} from '../../src/renderer/src/editor/line-facts'
import { fencesOf, type FenceIndex } from '../../src/renderer/src/editor/fence-index'
import { closesFence, fenceOpening, type FenceOpening } from '../../src/shared/fences'
import { setextHeadings } from '../../src/shared/setext'

/**
 * What each line of a note is, kept per version and rebuilt from the last by
 * rereading only the lines an edit touched (PROGRESS.md decision 128). The
 * passes that read every line on every keystroke ask it instead.
 */

const doc = (...lines: string[]): Text => Text.of(lines)

/** A note that counts the lines read from it, one at a time or all together. */
function counted(text: Text): { doc: Text; reads: () => number; reset: () => void } {
  let reads = 0
  const proxy = new Proxy(text, {
    get(target, key) {
      if (key === 'line') return (n: number) => (reads++, target.line(n))
      if (key === 'iterLines' || key === 'iter' || key === 'toString' || key === 'sliceString') {
        return (...args: unknown[]) => {
          reads += target.lines
          return (target[key] as (...a: unknown[]) => unknown).apply(target, args)
        }
      }
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    }
  })
  return { doc: proxy, reads: () => reads, reset: () => (reads = 0) }
}

/** The facts as plain values, to compare two indexes. */
function plain(facts: LineFacts): Array<[number, number, number]> {
  return Array.from({ length: facts.lines }, (_, i) => [
    [HEADING, QUOTE, COMMENT_FENCE, CALLOUT, TABLE_ROW, TABLE_RULE, MATH_ALONE, EMBED, FENCE_MARK].filter((flag) => facts.is(i + 1, flag)).reduce((a, b) => a | b, 0),
    facts.quoteDepth(i + 1),
    facts.footnotes(i + 1)
  ])
}

// The passes the index replaced, kept as the answers it must agree with.

const CODE_SPAN = /(`+)(?:[^`]|(?!\1)`)+\1/g

/** Every footnote numbered by reading the whole note, as the export does: a reference by its id's first place. */
function oldFootnoteNumbers(text: Text, fences: FenceIndex): Map<number, number> {
  const numbers = new Map<number, number>()
  const ids = new Map<string, number>()
  let next = 1
  for (let n = 1; n <= text.lines; n++) {
    if (fences.has(n)) continue
    const line = text.line(n)
    const visible = line.text.replace(CODE_SPAN, (code) => ' '.repeat(code.length))
    for (const hit of visible.matchAll(/(?<!\\)\^\[[^\]\n]+\]|\[\^([^\]]+)\]/g)) {
      const id = hit[1]?.trim()
      if (id !== undefined && !ids.has(id)) ids.set(id, next++)
      const number = id === undefined ? next++ : ids.get(id)!
      const label = hit.index === 0 && line.text.slice(hit[0].length).startsWith(':')
      if (!label) numbers.set(line.from + hit.index, number)
    }
  }
  return numbers
}

function oldCommentBlocks(text: Text, fences: FenceIndex): Set<number> {
  const lines = new Set<number>()
  let open = 0
  for (let n = 1; n <= text.lines; n++) {
    if (fences.has(n)) continue
    if (!/^\s*%%\s*$/.test(text.line(n).text)) {
      if (open) lines.add(n)
      continue
    }
    if (open) {
      for (let i = open; i <= n; i++) lines.add(i)
      open = 0
    } else {
      open = n
    }
  }
  if (open) for (let n = open; n <= text.lines; n++) lines.add(n)
  return lines
}

const OLD_CALLOUT = /^(\s*(?:>[ \t]*)+)\[!(\w+)\]([-+])?[ \t]?/
const oldDepth = (text: string): number => ((/^(\s*(?:>[ \t]*)+)/.exec(text)?.[1] ?? '').match(/>/g) ?? []).length

function oldCalloutRuns(text: Text): Array<{ start: number; end: number; kind: string; depth: number; fold: string }> {
  const runs = []
  for (let n = 1; n <= text.lines; n++) {
    const opener = OLD_CALLOUT.exec(text.line(n).text)
    if (!opener) continue
    const depth = (opener[1].match(/>/g) ?? []).length
    let end = n
    while (end + 1 <= text.lines && oldDepth(text.line(end + 1).text) >= depth) end++
    runs.push({ start: n, end, kind: opener[2].toLowerCase(), depth, fold: opener[3] ?? '' })
  }
  return runs.sort((a, b) => a.start - b.start || a.depth - b.depth)
}

/** Whether a line sits after an opening ``` or ~~~, as the handles, line classes and run bars count them. */
/** Whether a fence opened above the line is still open there, read line by line with the fence rule (decision 239). */
function insideMarks(text: Text, lineNumber: number): boolean {
  let open: FenceOpening | null = null
  for (let n = 1; n < lineNumber; n++) {
    const line = text.line(n).text
    if (!open) open = fenceOpening(line)
    else if (closesFence(line, open)) open = null
  }
  return open !== null
}

describe('the facts of a line', () => {
  const facts = scanLineFacts(
    doc(
      '# Heading',
      '> quoted',
      '  %%  ',
      '> > [!warning]- Careful',
      '| a | b |',
      '| --- | :-: |',
      '  $$E = mc^2$$  ',
      '  ![[picture.png|300]]',
      '  ```js',
      'a ^[one] and b ^[two], not \\^[three]',
      'plain'
    )
  )

  it('reads each kind of line', () => {
    expect(facts.lines).toBe(11)
    expect(facts.is(1, HEADING)).toBe(true)
    expect(facts.is(2, QUOTE)).toBe(true)
    expect(facts.is(3, COMMENT_FENCE)).toBe(true)
    expect(facts.is(4, CALLOUT)).toBe(true)
    expect(facts.is(4, QUOTE)).toBe(true)
    expect(facts.is(5, TABLE_ROW)).toBe(true)
    expect(facts.is(6, TABLE_ROW)).toBe(true)
    expect(facts.is(6, TABLE_RULE)).toBe(true)
    expect(facts.is(7, MATH_ALONE)).toBe(true)
    expect(facts.is(8, EMBED)).toBe(true)
    expect(facts.is(9, FENCE_MARK)).toBe(true)
  })

  it('keeps each line to its own kinds', () => {
    expect(facts.is(1, QUOTE)).toBe(false)
    expect(facts.is(5, TABLE_RULE)).toBe(false)
    expect(plain(facts)[10]).toEqual([0, 0, 0])
  })

  it('counts how deeply a line is quoted, and its inline footnotes', () => {
    expect(facts.quoteDepth(2)).toBe(1)
    expect(facts.quoteDepth(4)).toBe(2)
    expect(facts.quoteDepth(1)).toBe(0)
    expect(facts.footnotes(10)).toBe(2)
    expect(facts.footnotes(1)).toBe(0)
  })

  it('knows a heading only by its marks and a space', () => {
    expect(scanLineFacts(doc('#tag', '####### seven', '###### six')).is(3, HEADING)).toBe(true)
    expect(scanLineFacts(doc('#tag')).is(1, HEADING)).toBe(false)
    expect(scanLineFacts(doc('####### seven')).is(1, HEADING)).toBe(false)
  })
})

describe('the lines Git writes around a conflict (decision 172)', () => {
  const facts = scanLineFacts(
    doc(
      '<<<<<<< HEAD',
      'ours',
      '||||||| base',
      'old',
      '=======',
      'theirs',
      '>>>>>>> origin/main',
      '>>>>>>>',
      '> quoted',
      '>>>>>>>> eight',
      '======',
      '<<<<<<<x'
    )
  )

  it('marks each of them, and not the >>>>>>> line as a quote', () => {
    for (const n of [1, 3, 5, 7, 8]) expect(facts.is(n, CONFLICT)).toBe(true)
    expect(facts.is(7, QUOTE)).toBe(false)
    expect(facts.quoteDepth(7)).toBe(0)
  })

  it('leaves alone lines with more or fewer marks, or no space before the name', () => {
    for (const n of [2, 4, 6, 9, 10, 11, 12]) expect(facts.is(n, CONFLICT)).toBe(false)
    expect(facts.is(10, QUOTE)).toBe(true)
  })
})

describe('the asides on a line (decision 236)', () => {
  it('reads code spans first, so a %% inside code neither opens an aside nor closes one', () => {
    expect(inlineCommentSpans('x %%one%% y %%two%%')).toEqual([[2, 9], [12, 19]])
    expect(inlineCommentSpans('`a%%` b %%c%% d')).toEqual([[8, 13]])
    expect(inlineCommentSpans('%%a `b%%` c%%')).toEqual([[0, 13]])
    expect(inlineCommentSpans('`Second%%`a Second`%%')).toEqual([])
  })
})

describe('setextOf, and the lines that could underline a heading (decision 656)', () => {
  it('marks a line of = or - alone, under three spaces of indent at most', () => {
    const facts = scanLineFacts(Text.of(['===', '---', '   --', '    ---', '- item', '=a']))
    expect([1, 2, 3, 4, 5, 6].map((n) => facts.is(n, UNDERLINE))).toEqual([true, true, true, false, false, false])
  })

  it('finds the headings underlined with = or -', () => {
    expect(setextOf(Text.of(['Title', '=====', '', 'Part', '---']))).toEqual([
      { start: 0, underline: 1, level: 1 },
      { start: 3, underline: 4, level: 2 }
    ])
  })

  it('finds one underlined with seven =, the line Git also writes between the sides of a conflict', () => {
    expect(scanLineFacts(Text.of(['======='])).is(1, UNDERLINE)).toBe(true)
    expect(setextOf(Text.of(['Title', '=======']))).toEqual([{ start: 0, underline: 1, level: 1 }])
  })

  it('reads no line of a note where no line could underline a heading', () => {
    const doc = Text.of(Array.from({ length: 10_000 }, (_, n) => `Line ${n}`))
    // The editor keeps the facts up to date edit by edit.
    factsOf(doc)
    const read = vi.spyOn(doc, 'toJSON')
    expect(setextOf(doc)).toEqual([])
    expect(read).not.toHaveBeenCalled()
  })
})

describe('updateLineFacts', () => {
  const edited = (before: string, from: number, to: number, insert: string): { facts: LineFacts; after: Text } => {
    const state = EditorState.create({ doc: before })
    const tr = state.update({ changes: { from, to, insert } })
    return { facts: updateLineFacts(scanLineFacts(state.doc), tr.state.doc, tr.changes), after: tr.state.doc }
  }

  it('rereads the line typed into, and moves the lines below a line added', () => {
    const { facts } = edited('plain\n# head\n> quote', 0, 0, '> new\n')
    expect(plain(facts)).toEqual(plain(scanLineFacts(doc('> new', 'plain', '# head', '> quote'))))
  })

  it('drops the facts of lines taken out', () => {
    const { facts } = edited('# one\n> two\n%%\nfour', 6, 15, '')
    expect(plain(facts)).toEqual(plain(scanLineFacts(doc('# one', 'four'))))
  })

  it('keeps the same index when the text is unchanged', () => {
    const state = EditorState.create({ doc: '# a' })
    const facts = scanLineFacts(state.doc)
    const tr = state.update({ selection: { anchor: 1 } })
    expect(updateLineFacts(facts, tr.state.doc, tr.changes)).toBe(facts)
  })

  it('reads only the lines the edit touched, however long the note', () => {
    const lines = Array.from({ length: 2000 }, (_, i) => (i % 7 === 0 ? `# Heading ${i}` : `line ${i} with ^[a note]`))
    const state = EditorState.create({ doc: lines.join('\n') })
    const facts = scanLineFacts(state.doc)
    const at = state.doc.line(1500).from + 3
    const tr = state.update({ changes: { from: at, insert: 'typed\nmore' } })
    const note = counted(tr.state.doc)
    const next = updateLineFacts(facts, note.doc, tr.changes)
    expect(note.reads()).toBeLessThanOrEqual(3)
    expect(plain(next)).toEqual(plain(scanLineFacts(tr.state.doc)))
  })
})

describe('lineFactsField and factsOf', () => {
  it('keeps the index for each version of the note, built from the one before', () => {
    let state = EditorState.create({ doc: '# a\nb', extensions: [lineFactsField] })
    expect(factsOf(state.doc).is(1, HEADING)).toBe(true)
    state = state.update({ changes: { from: 0, insert: 'top\n' } }).state
    expect(state.field(lineFactsField)).toBe(factsOf(state.doc))
    expect(factsOf(state.doc).is(2, HEADING)).toBe(true)
    const moved = state.update({ selection: { anchor: 1 } }).state
    expect(moved.field(lineFactsField)).toBe(state.field(lineFactsField))
  })

  it('scans a note it has not seen, once', () => {
    const text = doc('# a')
    expect(factsOf(text)).toBe(factsOf(text))
  })
})

describe('what the facts answer', () => {
  it('finds a %% block, and leaves a %% inside code alone', () => {
    const text = doc('a', '%%', 'hidden', '```', '%%', '```', '%%', 'b')
    const ranges = commentRanges(text)
    expect(ranges.ranges).toEqual([{ start: 2, end: 7 }])
    expect(ranges.has(1)).toBe(false)
    expect(ranges.has(5)).toBe(true)
    expect(ranges.has(8)).toBe(false)
  })

  it('runs an unclosed %% block to the end of the note', () => {
    const ranges = commentRanges(doc('a', '%%', 'b', 'c'))
    expect(ranges.ranges).toEqual([{ start: 2, end: 4 }])
    expect(ranges.has(4)).toBe(true)
  })

  it('reads each callout to the last line quoted as deeply as its opener', () => {
    expect(calloutRuns(doc('> [!Note]+ Title', '> body', '> > [!tip]', '> > inner', '> outer again', 'after'))).toEqual([
      { start: 1, end: 5, kind: 'note', depth: 1, fold: '+' },
      { start: 3, end: 4, kind: 'tip', depth: 2, fold: '' }
    ])
  })

  it('numbers the inline footnotes on the lines asked about, counting every one above them', () => {
    const text = doc('a ^[one]', '```', 'x ^[in code]', '```', 'b ^[two] c ^[three]', 'd ^[four]')
    const numbers = footnoteNumbers(text, 5, 5)
    expect([...numbers.entries()]).toEqual([
      [text.line(5).from + 2, 2],
      [text.line(5).from + 11, 3]
    ])
  })

  it('numbers a footnote written straight after a word, as the export does, but not an escaped one (decision 219)', () => {
    const text = doc('First^[one] and second^[two].', 'Escaped \\^[not one].')
    expect([...footnoteNumbers(text, 1, 2).values()]).toEqual([1, 2])
  })

  it('gives no number to a footnote inside a code span (decision 219)', () => {
    const text = doc('Code `x^[in code]` then^[one].', '``a ^[b]`` and ^[two]')
    expect([...footnoteNumbers(text, 2, 2).entries()]).toEqual([[text.line(2).from + 15, 2]])
    expect([...footnoteNumbers(text, 1, 1).entries()]).toEqual([[text.line(1).from + 23, 1]])
  })

  it('finds where each code span on a line starts and ends', () => {
    expect(inlineCodeSpans('a `b` c ``d ` e`` f')).toEqual([
      [2, 5],
      [8, 17]
    ])
    expect(inlineCodeSpans('a lone ` tick')).toEqual([])
  })

  it('numbers references and inline footnotes as one, in the order written (third audit, editor 13)', () => {
    const text = doc('A claim[^1] and another[^note]. An inline one^[text] here.')
    expect([...footnoteNumbers(text, 1, 1).entries()]).toEqual([
      [7, 1],
      [23, 2],
      [45, 3]
    ])
  })

  it('gives a reference written again its first number', () => {
    const text = doc('a[^x] b^[i] c[^x] d[^ y ]', 'e[^y] f^[j]')
    expect([...footnoteNumbers(text, 1, 2).values()]).toEqual([1, 2, 1, 3, 3, 4])
    expect([...footnoteNumbers(text, 2, 2).values()]).toEqual([3, 4])
  })

  it('numbers a definition’s id where it is written, as the export does, but gives its label no number', () => {
    const text = doc('[^z]: Defined first.', '', 'Then[^z] and^[i].')
    expect(footnoteNumbers(text, 1, 1).size).toBe(0)
    expect([...footnoteNumbers(text, 3, 3).values()]).toEqual([1, 2])
  })

  it('leaves out a reference in a code span or a fence', () => {
    const text = doc('`[^a]` then[^b]', '```', '[^c]', '```', 'last^[i]')
    expect([...footnoteNumbers(text, 1, 5).values()]).toEqual([1, 2])
  })

  it('reads only the lines asked about for their footnotes', () => {
    const text = Text.of(Array.from({ length: 3000 }, (_, i) => `line ${i} ^[note ${i}]`))
    const note = counted(text)
    factsOf(note.doc)
    fencesOf(note.doc)
    note.reset()
    const numbers = footnoteNumbers(note.doc, 2900, 2905)
    expect(numbers.get(text.line(2900).from + text.line(2900).text.indexOf('^'))).toBe(2900)
    expect(note.reads()).toBeLessThanOrEqual(6)
  })

  it('pairs each fence with its own closing mark, as the handles and run bars do (decision 239)', () => {
    const fences = markedFences(doc('a', '```js', '~~~', 'b', '```', 'c'))
    expect(fences.ranges).toEqual([{ start: 2, end: 5 }])
    expect([1, 2, 3, 4, 5, 6].map((n) => fences.inside(n))).toEqual([false, false, true, true, true, false])
    expect(markedFences(doc('````md', '```js', 'x', '```', '````', '```a```')).ranges).toEqual([{ start: 1, end: 5 }])
    expect(markedFences(doc('a', '~~~', '```', 'b')).ranges).toEqual([{ start: 2, end: 0 }])
  })
})

describe('what the facts answer, for any note', () => {
  const line = fc.constantFrom(
    '```', '```js', '~~~', '$$', '%%', '  %%', '> [!note]', '> [!tip]- Fold', '> > [!warning]+', '> quote', '>> deep', '> > two',
    '# Head', '## Sub', '| a | b |', '| --- | --- |', '$$x^2$$', '![[pic.png]]', '![alt](a.png)', 'text ^[note] and ^[two]',
    '\\^[not one]', 'prose', '', '- item', '  - nested', 'word^[attached]', '`code ^[no]` then^[yes]',
    'see[^a] and[^b]', '[^a]: defined', '`[^c]` then[^c]', '^[^a] and [^[b]'
  )
  const note = fc.array(line, { maxLength: 40 }).map((lines) => Text.of(lines.length ? lines : ['']))

  it('finds the same %% blocks as reading every line', () => {
    fc.assert(
      fc.property(note, (text) => {
        const ranges = commentRanges(text)
        const expected = oldCommentBlocks(text, fencesOf(text))
        for (let n = 1; n <= text.lines; n++) expect(ranges.has(n)).toBe(expected.has(n))
      })
    )
  })

  it('finds the same callouts as reading every line', () => {
    fc.assert(
      fc.property(note, (text) => {
        expect(calloutRuns(text)).toEqual(oldCalloutRuns(text))
      })
    )
  })

  it('finds the same setext headings as reading every line', () => {
    const underlined = fc.array(fc.constantFrom('Words', '===', '---', '=======', '', '- item', '```', '---\ntitle: x'))
    fc.assert(
      fc.property(underlined, (lines) => {
        const text = Text.of(lines.length ? lines.join('\n').split('\n') : [''])
        expect(setextOf(text)).toEqual(setextHeadings(text.toJSON()))
      })
    )
  })

  it('numbers any run of lines as numbering the whole note does', () => {
    fc.assert(
      fc.property(note, fc.nat(), fc.nat(), (text, a, b) => {
        const from = 1 + (a % text.lines)
        const to = from + (b % (text.lines - from + 1))
        const whole = oldFootnoteNumbers(text, fencesOf(text))
        const span = new Map([...whole].filter(([at]) => at >= text.line(from).from && at <= text.line(to).to))
        expect(footnoteNumbers(text, from, to)).toEqual(span)
      })
    )
  })

  it('puts a line inside the marks exactly when a fence opened above it is still open', () => {
    fc.assert(
      fc.property(note, (text) => {
        const fences = markedFences(text)
        for (let n = 1; n <= text.lines; n++) expect(fences.inside(n)).toBe(insideMarks(text, n))
      })
    )
  })
})

describe('updateLineFacts, for any note and any edit', () => {
  const line = fc.constantFrom('```', '%%', '> [!note]', '> quote', '# Head', '| a |', '| - |', '$$x$$', '![[p]]', 'a ^[n]', 'prose', '', '  - item')
  const source = fc.array(line, { maxLength: 30 }).map((lines) => lines.join('\n'))
  const insert = fc.array(fc.oneof(line, fc.string({ maxLength: 6 })), { maxLength: 4 }).map((lines) => lines.join('\n'))

  it('agrees with a scan of the whole note after a run of edits, each built on the last', () => {
    fc.assert(
      fc.property(source, fc.array(fc.tuple(fc.nat(), fc.nat(), insert), { maxLength: 8 }), (start, edits) => {
        let state = EditorState.create({ doc: start })
        let facts = scanLineFacts(state.doc)
        for (const [a, b, text] of edits) {
          const length = state.doc.length
          const from = a % (length + 1)
          const to = from + (b % (length - from + 1))
          const tr = state.update({ changes: { from, to, insert: text } })
          facts = updateLineFacts(facts, tr.state.doc, tr.changes)
          state = tr.state
        }
        expect(plain(facts)).toEqual(plain(scanLineFacts(state.doc)))
      }),
      { numRuns: 300 }
    )
  })

  it('agrees after an edit made of several changes at once', () => {
    fc.assert(
      fc.property(source, fc.array(fc.tuple(fc.nat(), insert), { minLength: 2, maxLength: 4 }), (start, inserts) => {
        const state = EditorState.create({ doc: start })
        const length = state.doc.length
        const changes = inserts.map(([at, text]) => ({ from: at % (length + 1), insert: text }))
        const tr = state.update({ changes })
        expect(plain(updateLineFacts(scanLineFacts(state.doc), tr.state.doc, tr.changes))).toEqual(plain(scanLineFacts(tr.state.doc)))
      })
    )
  })
})
