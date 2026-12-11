import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  chunkAtLine,
  kindOf,
  lineDiff,
  lineMarks,
  revertChunk,
  revertEdit,
  splitLines,
  summarize,
  summaryLabel,
  type LineChunk
} from '../../src/shared/line-changes'

const lines = (...rows: string[]): string => rows.join('\n')

/** The first text with each chunk's lines taken from the second, which should be the second. */
function applyChunks(a: string, b: string, chunks: LineChunk[]): string {
  const from = splitLines(a)
  const to = splitLines(b)
  const out: string[] = []
  let at = 0
  for (const chunk of chunks) {
    out.push(...from.slice(at, chunk.fromA), ...to.slice(chunk.fromB, chunk.toB))
    at = chunk.toA
  }
  return [...out, ...from.slice(at)].join('\n')
}

/** How many lines the longest common subsequence of two texts has, the plain way, to check the diff against. */
function longestShared(a: string[], b: string[]): number {
  let row = new Array<number>(b.length + 1).fill(0)
  for (const line of a) {
    const next = [0]
    for (let j = 0; j < b.length; j++) next.push(line === b[j] ? row[j] + 1 : Math.max(row[j + 1], next[j]))
    row = next
  }
  return row[b.length]
}

describe('lineDiff', () => {
  it('pairs the lines both texts end with in place, so the blank line after a final newline is not matched across a change (decision 174)', () => {
    expect(lineDiff('alpha\n', '\n')).toEqual([{ fromA: 0, toA: 1, fromB: 0, toB: 1 }])
    expect(lineDiff('alpha beta\ngamma\n', '\n')).toEqual([{ fromA: 0, toA: 2, fromB: 0, toB: 1 }])
    expect(lineDiff('\nkeep\n', 'new\n\nkeep\n')).toEqual([{ fromA: 0, toA: 0, fromB: 0, toB: 1 }])
  })

  it('finds nothing between equal texts', () => {
    expect(lineDiff('a\nb\n', 'a\nb\n')).toEqual([])
    expect(lineDiff('', '')).toEqual([])
  })

  it('finds a changed line as one chunk over the same line on both sides', () => {
    expect(lineDiff(lines('a', 'b', 'c'), lines('a', 'B', 'c'))).toEqual([{ fromA: 1, toA: 2, fromB: 1, toB: 2 }])
  })

  it('finds lines added and lines removed as chunks empty on one side', () => {
    expect(lineDiff(lines('a', 'c'), lines('a', 'b1', 'b2', 'c'))).toEqual([{ fromA: 1, toA: 1, fromB: 1, toB: 3 }])
    expect(lineDiff(lines('a', 'b', 'c'), lines('a', 'c'))).toEqual([{ fromA: 1, toA: 2, fromB: 1, toB: 1 }])
  })

  it('keeps separate changes apart, with the lines between them untouched', () => {
    expect(lineDiff(lines('a', 'b', 'c', 'd', 'e'), lines('A', 'b', 'c', 'd', 'E', 'f'))).toEqual([
      { fromA: 0, toA: 1, fromB: 0, toB: 1 },
      { fromA: 4, toA: 5, fromB: 4, toB: 6 }
    ])
  })

  it('finds a line moved down as one removal and one addition', () => {
    expect(lineDiff(lines('# Title', 'one', 'two', 'three'), lines('# Title', 'two', 'three', 'one'))).toEqual([
      { fromA: 1, toA: 2, fromB: 1, toB: 1 },
      { fromA: 4, toA: 4, fromB: 3, toB: 4 }
    ])
  })

  it('adds one line before a text whose lines repeat, rather than redoing it', () => {
    expect(lineDiff(lines('a', 'b', 'a'), lines('b', 'a', 'b', 'a'))).toEqual([{ fromA: 0, toA: 0, fromB: 0, toB: 1 }])
  })

  // The example in Myers' paper, whose shortest script has five edits.
  it('finds the fewest changes when lines repeat and swap places', () => {
    const chunks = lineDiff(lines('a', 'b', 'c', 'a', 'b', 'b', 'a'), lines('c', 'b', 'a', 'b', 'a', 'c'))
    expect(chunks).toEqual([
      { fromA: 0, toA: 1, fromB: 0, toB: 1 },
      { fromA: 2, toA: 3, fromB: 2, toB: 2 },
      { fromA: 5, toA: 6, fromB: 4, toB: 4 },
      { fromA: 7, toA: 7, fromB: 5, toB: 6 }
    ])
  })

  it('treats a text and the empty text as all added or all removed', () => {
    expect(lineDiff('', 'x\ny')).toEqual([{ fromA: 0, toA: 1, fromB: 0, toB: 2 }])
    expect(lineDiff('x\ny', '')).toEqual([{ fromA: 0, toA: 2, fromB: 0, toB: 1 }])
  })

  it('gives one change over the whole middle of two long texts that share nothing there, quickly', () => {
    const a = Array.from({ length: 1500 }, (_, i) => `old ${i}`).join('\n')
    const b = Array.from({ length: 1500 }, (_, i) => `new ${i}`).join('\n')
    const started = performance.now()
    expect(lineDiff(`top\n${a}\nend`, `top\n${b}\nend`)).toEqual([{ fromA: 1, toA: 1501, fromB: 1, toB: 1501 }])
    expect(performance.now() - started).toBeLessThan(1500)
  })

  // Every keystroke in a note under Git diffs it against the last commit, and the search kept a copy of its whole
  // state at each step: a note mostly rewritten cost 80 ms a keystroke on a Mac and over 2 s on a busy machine, and
  // 5,000 rewritten lines needed gigabytes (decision 136). The limits leave room for a slow machine.
  it('diffs a 5,000-line note whose every line was reworded, at once', () => {
    const a = Array.from({ length: 5000 }, (_, i) => `old ${i}`).join('\n')
    const b = Array.from({ length: 5000 }, (_, i) => `new ${i}`).join('\n')
    const started = performance.now()
    expect(lineDiff(a, b)).toEqual([{ fromA: 0, toA: 5000, fromB: 0, toB: 5000 }])
    expect(performance.now() - started).toBeLessThan(150)
  })

  it('diffs a 5,000-line note with every other line reworded, at once', () => {
    const a = Array.from({ length: 5000 }, (_, i) => `line ${i}`).join('\n')
    const b = Array.from({ length: 5000 }, (_, i) => (i % 2 ? `line ${i}, reworded` : `line ${i}`)).join('\n')
    const started = performance.now()
    const chunks = lineDiff(a, b)
    expect(performance.now() - started).toBeLessThan(150)
    expect(chunks).toHaveLength(2500)
    expect(chunks[0]).toEqual({ fromA: 1, toA: 2, fromB: 1, toB: 2 })
    expect(chunks[2499]).toEqual({ fromA: 4999, toA: 5000, fromB: 4999, toB: 5000 })
  })

  it('counts a final newline as a line of its own, as an editor shows it', () => {
    expect(splitLines('a\n')).toEqual(['a', ''])
    expect(lineDiff('a', 'a\n')).toEqual([{ fromA: 1, toA: 1, fromB: 1, toB: 2 }])
  })
})

describe('what a chunk is', () => {
  it('is added, deleted or modified by which side has lines', () => {
    expect(kindOf({ fromA: 2, toA: 2, fromB: 2, toB: 4 })).toBe('added')
    expect(kindOf({ fromA: 2, toA: 3, fromB: 2, toB: 2 })).toBe('deleted')
    expect(kindOf({ fromA: 2, toA: 3, fromB: 2, toB: 5 })).toBe('modified')
  })

  it('sums lines added and removed, and says so in words', () => {
    const chunks = lineDiff(lines('a', 'b', 'c', 'd'), lines('a', 'B', 'B2', 'd', 'e'))
    expect(summarize(chunks)).toEqual({ changes: 2, added: 3, removed: 2 })
    expect(summaryLabel(summarize(chunks))).toBe('2 changes, 3 lines added, 2 removed')
    expect(summaryLabel({ changes: 1, added: 1, removed: 0 })).toBe('1 change, 1 line added')
    expect(summaryLabel({ changes: 1, added: 0, removed: 1 })).toBe('1 change, 1 line removed')
    expect(summaryLabel({ changes: 0, added: 0, removed: 0 })).toBe('No changes')
  })
})

describe('marks in the gutter', () => {
  it('marks added and changed lines, and a removal on the line after the gap', () => {
    const chunks: LineChunk[] = [
      { fromA: 0, toA: 1, fromB: 0, toB: 1 },
      { fromA: 2, toA: 2, fromB: 2, toB: 4 },
      { fromA: 4, toA: 6, fromB: 6, toB: 6 }
    ]
    expect(lineMarks(chunks, 8)).toEqual([
      { line: 0, kind: 'modified' },
      { line: 2, kind: 'added' },
      { line: 3, kind: 'added' },
      { line: 6, kind: 'deleted' }
    ])
  })

  it('puts a removal at the very end on the last line', () => {
    expect(lineMarks([{ fromA: 3, toA: 5, fromB: 3, toB: 3 }], 3)).toEqual([{ line: 2, kind: 'deleted' }])
  })

  it('finds the chunk a line belongs to, a removal belonging to the line it is marked on', () => {
    const chunks: LineChunk[] = [
      { fromA: 1, toA: 2, fromB: 1, toB: 3 },
      { fromA: 5, toA: 7, fromB: 6, toB: 6 }
    ]
    expect(chunkAtLine(chunks, 2, 10)).toBe(chunks[0])
    expect(chunkAtLine(chunks, 6, 10)).toBe(chunks[1])
    expect(chunkAtLine(chunks, 4, 10)).toBeNull()
    expect(chunkAtLine([{ fromA: 3, toA: 5, fromB: 3, toB: 3 }], 2, 3)).toEqual({ fromA: 3, toA: 5, fromB: 3, toB: 3 })
  })
})

describe('putting changes back', () => {
  it('reverts one chunk and leaves the others', () => {
    const before = lines('a', 'b', 'c', 'd')
    const after = lines('A', 'b', 'c', 'D', 'e')
    const [first, second] = lineDiff(before, after)
    expect(revertChunk(after, before, first)).toBe(lines('a', 'b', 'c', 'D', 'e'))
    expect(revertChunk(after, before, second)).toBe(lines('A', 'b', 'c', 'd'))
  })
})

describe('revertEdit', () => {
  const apply = (text: string, edit: { from: number; to: number; insert: string }): string =>
    text.slice(0, edit.from) + edit.insert + text.slice(edit.to)

  it('replaces only a changed line, so the caret elsewhere stays put', () => {
    const [chunk] = lineDiff('a\nb\nc', 'a\nB\nc')
    expect(revertEdit('a\nB\nc', 'a\nb\nc', chunk)).toEqual({ from: 2, to: 3, insert: 'b' })
  })

  it('removes added lines with their line break, at the start, middle and end', () => {
    for (const [now, before] of [['x\na', 'a'], ['a\nx\nb', 'a\nb'], ['a\nx', 'a']]) {
      const [chunk] = lineDiff(before, now)
      expect(apply(now, revertEdit(now, before, chunk))).toBe(before)
    }
  })

  it('puts removed lines back, at the start, middle and end', () => {
    for (const [now, before] of [['a', 'x\na'], ['a\nb', 'a\nx\nb'], ['a', 'a\nx']]) {
      const [chunk] = lineDiff(before, now)
      expect(apply(now, revertEdit(now, before, chunk))).toBe(before)
    }
  })
})

describe('revertEdit, for any two texts', () => {
  it('gives the same text as reverting the chunk whole', () => {
    fc.assert(
      fc.property(text, text, (a, b) => {
        for (const chunk of lineDiff(a, b)) {
          const edit = revertEdit(b, a, chunk)
          expect(b.slice(0, edit.from) + edit.insert + b.slice(edit.to)).toBe(revertChunk(b, a, chunk))
        }
      })
    )
  })
})

const text = fc
  .array(fc.constantFrom('a', 'b', 'c', '', 'a b', '#'), { maxLength: 14 })
  .map((rows) => rows.join('\n'))

describe('lineDiff, for any two texts', () => {
  it('gives chunks that turn the first into the second', () => {
    fc.assert(
      fc.property(text, text, (a, b) => {
        expect(applyChunks(a, b, lineDiff(a, b))).toBe(b)
      })
    )
  })

  it('gives chunks in order, apart, and never empty on both sides', () => {
    fc.assert(
      fc.property(text, text, (a, b) => {
        const chunks = lineDiff(a, b)
        chunks.forEach((chunk, i) => {
          expect(chunk.toA - chunk.fromA + chunk.toB - chunk.fromB).toBeGreaterThan(0)
          const next = chunks[i + 1]
          if (next) expect(next.fromA).toBeGreaterThan(chunk.toA)
        })
      })
    )
  })

  it('gets back the first text by reverting every chunk, last first', () => {
    fc.assert(
      fc.property(text, text, (a, b) => {
        const back = [...lineDiff(a, b)].reverse().reduce((now, chunk) => revertChunk(now, a, chunk), b)
        expect(back).toBe(a)
      })
    )
  })

  it('changes as few lines as can be: all but the longest run of lines both texts share, in order', () => {
    fc.assert(
      fc.property(text, text, (a, b) => {
        const { added, removed } = summarize(lineDiff(a, b))
        const left = splitLines(a)
        const right = splitLines(b)
        expect(added + removed).toBe(left.length + right.length - 2 * longestShared(left, right))
      })
    )
  })

  it('changes no more lines than a text has', () => {
    fc.assert(
      fc.property(text, text, (a, b) => {
        const { added, removed } = summarize(lineDiff(a, b))
        expect(added).toBeLessThanOrEqual(splitLines(b).length)
        expect(removed).toBeLessThanOrEqual(splitLines(a).length)
      })
    )
  })
})
