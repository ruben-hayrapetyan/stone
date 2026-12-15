import fc from 'fast-check'
import { EditorState, Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { fenceField, fencesOf, scanFences, updateFences } from '../../src/renderer/src/editor/fence-index'
import { closesFence, fenceOpening } from '../../src/shared/fences'

/**
 * The line-by-line scan the index replaced, kept as the answer it must agree with. A fence closes on its own mark,
 * at least as long, with nothing after (decision 239).
 */
function lineByLine(doc: Text): Map<number, { lang: string; start: number; end: number }> {
  const MATH_FENCE_RE = /^\s*\$\$\s*$/
  const info = new Map<number, { lang: string; start: number; end: number }>()
  let mark = ''
  let depth = 0
  let start = 0
  let lang = ''
  for (let n = 1; n <= doc.lines; n++) {
    const text = doc.line(n).text
    const math = MATH_FENCE_RE.test(text)
    if (!mark) {
      const fence = fenceOpening(text)
      if (fence) {
        mark = fence.mark
        depth = fence.depth
        lang = fence.info.split(/\s/)[0]
        start = n
      } else if (math) {
        mark = '$$'
        depth = 0
        lang = 'math'
        start = n
      }
      continue
    }
    if (mark === '$$' ? math : closesFence(text, { mark, depth })) {
      for (let i = start; i <= n; i++) info.set(i, { lang, start, end: n })
      mark = ''
      continue
    }
    info.set(n, { lang, start, end: 0 })
  }
  return info
}

function agrees(index: ReturnType<typeof scanFences>, doc: Text): void {
  const expected = lineByLine(doc)
  for (let n = 1; n <= doc.lines; n++) {
    const fence = index.get(n)
    expect(index.has(n)).toBe(expected.has(n))
    expect(fence && { lang: fence.lang, start: fence.start, end: fence.end }).toEqual(expected.get(n))
  }
}

const doc = (...lines: string[]): Text => Text.of(lines)

describe('scanFences', () => {
  it('maps every line of a closed block, fences included, to the block', () => {
    const index = scanFences(doc('prose', '```js', 'let a', '```', 'after'))
    expect(index.has(1)).toBe(false)
    expect(index.get(2)).toMatchObject({ lang: 'js', start: 2, end: 4 })
    expect(index.get(3)).toMatchObject({ lang: 'js', start: 2, end: 4 })
    expect(index.get(4)).toMatchObject({ lang: 'js', start: 2, end: 4 })
    expect(index.has(5)).toBe(false)
  })

  it('reads $$ as display maths, closed only by another $$', () => {
    const index = scanFences(doc('$$', '```', 'x^2', '$$'))
    expect(index.get(2)).toMatchObject({ lang: 'math', start: 1, end: 4 })
    expect(index.regions).toHaveLength(1)
  })

  it('closes a block only with the mark that opened it', () => {
    const index = scanFences(doc('~~~', '```', '$$', '~~~'))
    expect(index.regions).toEqual([expect.objectContaining({ lang: '', start: 1, end: 4 })])
  })

  it('leaves an unclosed block open to the end, its opening line unmapped while it stays open', () => {
    const index = scanFences(doc('a', '```py', 'x = 1', 'y = 2'))
    expect(index.has(2)).toBe(false)
    expect(index.get(3)).toMatchObject({ lang: 'py', start: 2, end: 0 })
    expect(index.get(4)).toMatchObject({ lang: 'py', start: 2, end: 0 })
  })

  it('finds nothing in prose, and nothing before the first block', () => {
    expect(scanFences(doc('one', 'two')).regions).toEqual([])
    expect(scanFences(doc('one', '```', '```')).get(1)).toBeUndefined()
  })
})

function edited(before: string, from: number, to: number, insert: string): { index: ReturnType<typeof scanFences>; after: Text } {
  const state = EditorState.create({ doc: before })
  const tr = state.update({ changes: { from, to, insert } })
  return { index: updateFences(scanFences(state.doc), tr.state.doc, tr.changes), after: tr.state.doc }
}

describe('FenceIndex.inBlock (decision 656)', () => {
  const index = (...lines: string[]) => scanFences(Text.of(lines))

  it('is true on a closed block’s lines, its two fences included, and false around it', () => {
    const fences = index('Words', '```js', 'let a = 1', '```', 'After')
    expect([1, 2, 3, 4, 5].map((n) => fences.inBlock(n))).toEqual([false, true, true, true, false])
  })

  it('is true from the opening of a block left open to the end of the note', () => {
    const fences = index('Words', '```py', 'x = 1')
    expect([1, 2, 3].map((n) => fences.inBlock(n))).toEqual([false, true, true])
  })

  it('is true between $$ lines', () => {
    const fences = index('$$', 'x^2', '$$', 'Words')
    expect([1, 2, 3, 4].map((n) => fences.inBlock(n))).toEqual([true, true, true, false])
  })

  it('is false throughout a note with no fence', () => {
    expect(index('One', 'Two').inBlock(1)).toBe(false)
  })
})

describe('updateFences', () => {
  const NOTE = 'intro\n```js\nlet a\n```\nmiddle\n$$\nx\n$$\nend'

  it('shifts the blocks below a line added in prose', () => {
    const { index, after } = edited(NOTE, 0, 0, 'new line\n')
    expect(index.get(3)).toMatchObject({ start: 3, end: 5 })
    expect(index.get(8)).toMatchObject({ lang: 'math', start: 7, end: 9 })
    agrees(index, after)
  })

  it('shifts an unclosed block below the edit, and keeps it open', () => {
    const { index, after } = edited('top\n\n```sh\nls', 0, 0, 'more\n')
    expect(index.get(5)).toMatchObject({ lang: 'sh', start: 4, end: 0 })
    agrees(index, after)
  })

  it('rereads a block that was typed into', () => {
    const at = NOTE.indexOf('let a') + 5
    const { index, after } = edited(NOTE, at, at, '\nlet b')
    expect(index.get(2)).toMatchObject({ start: 2, end: 5 })
    agrees(index, after)
  })

  it('opens a fence that swallows the rest of the note', () => {
    // A tilde fence: a backtick one would pair with the block below it.
    const { index, after } = edited(NOTE, 5, 5, '\n~~~')
    agrees(index, after)
  })

  it('removes a closing fence, and puts it back', () => {
    const closer = NOTE.indexOf('```\nmiddle')
    let state = EditorState.create({ doc: NOTE })
    let index = scanFences(state.doc)
    for (const changes of [{ from: closer, to: closer + 4 }, { from: closer, insert: '```\n' }]) {
      const tr = state.update({ changes })
      index = updateFences(index, tr.state.doc, tr.changes)
      state = tr.state
      agrees(index, state.doc)
    }
    expect(state.doc.toString()).toBe(NOTE)
  })

  it('handles an edit on the last line, and one that empties the note', () => {
    const last = edited(NOTE, NOTE.length, NOTE.length, '\n```')
    agrees(last.index, last.after)
    const empty = edited(NOTE, 0, NOTE.length, '')
    expect(empty.index.regions).toEqual([])
  })

  it('keeps the same index when the text is unchanged', () => {
    const state = EditorState.create({ doc: NOTE })
    const before = scanFences(state.doc)
    const tr = state.update({ selection: { anchor: 3 } })
    expect(updateFences(before, tr.state.doc, tr.changes)).toBe(before)
  })
})

describe('fenceField and fencesOf', () => {
  it('keeps the index for each version of the note, built from the one before', () => {
    let state = EditorState.create({ doc: 'a\n```\ncode\n```', extensions: [fenceField] })
    expect(fencesOf(state.doc).get(3)).toMatchObject({ start: 2, end: 4 })
    state = state.update({ changes: { from: 0, insert: 'top\n' } }).state
    expect(state.field(fenceField)).toBe(fencesOf(state.doc))
    expect(fencesOf(state.doc).get(4)).toMatchObject({ start: 3, end: 5 })
    const moved = state.update({ selection: { anchor: 1 } }).state
    expect(moved.field(fenceField)).toBe(state.field(fenceField))
  })

  it('scans a note it has not seen, once', () => {
    const text = doc('```', 'x', '```')
    expect(fencesOf(text)).toBe(fencesOf(text))
  })
})

describe('updateFences, for any note and any edit', () => {
  const line = fc.constantFrom(
    '```', '```js', '~~~', '$$', '  ```', 'prose', 'let a = 1', '', '- item', '$$ not maths',
    '> ```', '> ```py', '>> ```', '> x'
  )
  const note = fc.array(line, { maxLength: 30 }).map((lines) => lines.join('\n'))
  const insert = fc.array(line, { maxLength: 4 }).map((lines) => lines.join('\n'))

  it('agrees with a scan of the whole note after the edit', () => {
    fc.assert(
      fc.property(note, fc.nat(), fc.nat(), insert, fc.boolean(), (before, a, b, text, newline) => {
        const from = before.length === 0 ? 0 : a % (before.length + 1)
        const to = from + (before.length - from === 0 ? 0 : b % (before.length - from + 1))
        const { index, after } = edited(before, from, to, newline ? `${text}\n` : text)
        expect(index.regions).toEqual(scanFences(after).regions)
        agrees(index, after)
      }),
      { numRuns: 500 }
    )
  })

  it('agrees after a run of edits, each built on the last', () => {
    fc.assert(
      fc.property(note, fc.array(fc.tuple(fc.nat(), fc.nat(), insert), { maxLength: 8 }), (start, edits) => {
        let state = EditorState.create({ doc: start })
        let index = scanFences(state.doc)
        for (const [a, b, text] of edits) {
          const length = state.doc.length
          const from = a % (length + 1)
          const to = from + (b % (length - from + 1))
          const tr = state.update({ changes: { from, to, insert: text } })
          index = updateFences(index, tr.state.doc, tr.changes)
          state = tr.state
        }
        expect(index.regions).toEqual(scanFences(state.doc).regions)
      })
    )
  })
})
