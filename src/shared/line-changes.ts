/**
 * What changed between two versions of a text, line by line: for the marks
 * beside lines that differ from the last commit, and for putting one change
 * back. Lines are counted from 0, and ranges are half-open, so a chunk with
 * `fromA === toA` added lines and one with `fromB === toB` removed them.
 */

export interface LineChunk {
  fromA: number
  toA: number
  fromB: number
  toB: number
}

export type ChangeKind = 'added' | 'deleted' | 'modified'

export interface ChangeSummary {
  changes: number
  added: number
  removed: number
}

/** A text's lines as an editor shows them, so a final newline is an empty last line. */
export function splitLines(text: string): string[] {
  return text.split('\n')
}

/** The shortest set of line changes from `a` to `b`. */
export function lineDiff(a: string, b: string): LineChunk[] {
  const left = splitLines(a)
  const right = splitLines(b)
  return chunksBetween(sharedLines(left, right), left.length, right.length)
}

type Pair = [number, number]

/**
 * The pairs of equal lines on one shortest path of edits, as [lineInA, lineInB], in order. Every keystroke in a
 * note under Git asks this of the whole note against the last commit. A line found in only one text can never be
 * one of the pairs, so those are set aside first: a note whose lines were reworded is then answered at once. The
 * search after that is Myers' linear-space one, whose memory grows with the texts rather than with the number of
 * edits squared; the version that kept every step's state needed gigabytes for 5,000 rewritten lines
 * (decision 136).
 */
function sharedLines(a: string[], b: string[]): Pair[] {
  // The lines both texts start and end with are paired in place first. Once the others were set aside, the blank
  // line after a final newline could pair with a blank line anywhere in the other text, which split one change
  // into two (decision 174).
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  const midA = a.slice(head, a.length - tail)
  const midB = b.slice(head, b.length - tail)
  const inA = new Set(midA)
  const inB = new Set(midB)
  const keptA = midA.flatMap((line, i) => (inB.has(line) ? [i] : []))
  const keptB = midB.flatMap((line, i) => (inA.has(line) ? [i] : []))
  const middle: Pair[] = []
  walk(
    keptA.map((i) => midA[i]),
    keptB.map((i) => midB[i]),
    { aLo: 0, aHi: keptA.length, bLo: 0, bHi: keptB.length },
    middle
  )
  const pairs: Pair[] = []
  for (let i = 0; i < head; i++) pairs.push([i, i])
  for (const [x, y] of middle) pairs.push([head + keptA[x], head + keptB[y]])
  for (let i = tail; i > 0; i--) pairs.push([a.length - i, b.length - i])
  return pairs
}

interface Span {
  aLo: number
  aHi: number
  bLo: number
  bHi: number
}

/** Add the pairs on a shortest path through one span of both texts to `pairs`, in order. */
function walk(a: string[], b: string[], span: Span, pairs: Pair[]): void {
  let { aLo, aHi, bLo, bHi } = span
  while (aLo < aHi && bLo < bHi && a[aLo] === b[bLo]) pairs.push([aLo++, bLo++])
  let tail = 0
  while (aHi > aLo && bHi > bLo && a[aHi - 1] === b[bHi - 1]) {
    aHi--
    bHi--
    tail++
  }
  if (aLo < aHi && bLo < bHi) {
    const [x, y, u, v] = middleSnake(a, b, { aLo, aHi, bLo, bHi })
    walk(a, b, { aLo, aHi: x, bLo, bHi: y }, pairs)
    for (let i = 0; i < u - x; i++) pairs.push([x + i, y + i])
    walk(a, b, { aLo: u, aHi, bLo: v, bHi }, pairs)
  }
  for (let i = 0; i < tail; i++) pairs.push([aHi + i, bHi + i])
}

/**
 * A run of equal lines, possibly empty, on a shortest path through the span with about half the edits on each
 * side of it, as [x, y, u, v] for the run from (x, y) to (u, v). Paths are searched from both corners at once
 * until they meet. Diagonal k holds the points where x - y = k; `forward` keeps the furthest x each forward path
 * has reached on its diagonal, and `backward` the nearest x each path from the far corner has.
 */
function middleSnake(a: string[], b: string[], { aLo, aHi, bLo, bHi }: Span): [number, number, number, number] {
  const n = aHi - aLo
  const m = bHi - bLo
  const delta = n - m
  const odd = delta % 2 !== 0
  const most = Math.ceil((n + m) / 2)
  const forward = new Int32Array(2 * most + 3)
  const backward = new Int32Array(2 * most + 3)
  const f = (k: number): number => k + most + 1
  const r = (k: number): number => k - delta + most + 1
  backward[r(delta - 1)] = n
  // The paths always meet within `most` rounds, ending the search.
  let snake: [number, number, number, number] | null = null
  for (let d = 0; snake === null; d++) {
    for (let k = -d; k <= d && snake === null; k += 2) {
      let x = k === -d || (k !== d && forward[f(k - 1)] < forward[f(k + 1)]) ? forward[f(k + 1)] : forward[f(k - 1)] + 1
      let y = x - k
      const fromX = x
      const fromY = y
      while (x < n && y < m && a[aLo + x] === b[bLo + y]) {
        x++
        y++
      }
      forward[f(k)] = x
      if (odd && k >= delta - (d - 1) && k <= delta + (d - 1) && x >= backward[r(k)]) snake = [aLo + fromX, bLo + fromY, aLo + x, bLo + y]
    }
    for (let k = delta - d; k <= delta + d && snake === null; k += 2) {
      let x = k === delta + d || (k !== delta - d && backward[r(k + 1)] > backward[r(k - 1)]) ? backward[r(k - 1)] : backward[r(k + 1)] - 1
      let y = x - k
      const toX = x
      const toY = y
      while (x > 0 && y > 0 && a[aLo + x - 1] === b[bLo + y - 1]) {
        x--
        y--
      }
      backward[r(k)] = x
      if (!odd && k >= -d && k <= d && x <= forward[f(k)]) snake = [aLo + x, bLo + y, aLo + toX, bLo + toY]
    }
  }
  return snake
}

/** The gaps between runs of equal lines, which are the changes. */
function chunksBetween(same: [number, number][], lengthA: number, lengthB: number): LineChunk[] {
  const chunks: LineChunk[] = []
  let a = 0
  let b = 0
  for (const [x, y] of [...same, [lengthA, lengthB] as [number, number]]) {
    if (x > a || y > b) chunks.push({ fromA: a, toA: x, fromB: b, toB: y })
    a = x + 1
    b = y + 1
  }
  return chunks
}

export function kindOf(chunk: LineChunk): ChangeKind {
  if (chunk.fromA === chunk.toA) return 'added'
  if (chunk.fromB === chunk.toB) return 'deleted'
  return 'modified'
}

export function summarize(chunks: LineChunk[]): ChangeSummary {
  return {
    changes: chunks.length,
    added: chunks.reduce((sum, chunk) => sum + chunk.toB - chunk.fromB, 0),
    removed: chunks.reduce((sum, chunk) => sum + chunk.toA - chunk.fromA, 0)
  }
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

export function summaryLabel({ changes, added, removed }: ChangeSummary): string {
  if (changes === 0) return 'No changes'
  const parts = [count(changes, 'change')]
  if (added > 0) parts.push(`${count(added, 'line')} added`)
  if (removed > 0) parts.push(added > 0 ? `${removed} removed` : `${count(removed, 'line')} removed`)
  return parts.join(', ')
}

/** The line a removal is marked on: the one after the gap, or the last line when the gap is at the end. */
function deletionLine(chunk: LineChunk, lineCount: number): number {
  return Math.min(chunk.fromB, lineCount - 1)
}

/** One mark per changed line of the new text, for the gutter. */
export function lineMarks(chunks: LineChunk[], lineCount: number): { line: number; kind: ChangeKind }[] {
  return chunks.flatMap((chunk): { line: number; kind: ChangeKind }[] => {
    const kind = kindOf(chunk)
    if (kind === 'deleted') return [{ line: deletionLine(chunk, lineCount), kind }]
    return Array.from({ length: chunk.toB - chunk.fromB }, (_, i) => ({ line: chunk.fromB + i, kind }))
  })
}

/** The change a gutter mark on `line` stands for. */
export function chunkAtLine(chunks: LineChunk[], line: number, lineCount: number): LineChunk | null {
  return (
    chunks.find((chunk) =>
      kindOf(chunk) === 'deleted' ? deletionLine(chunk, lineCount) === line : line >= chunk.fromB && line < chunk.toB
    ) ?? null
  )
}

/** `current` with one chunk's lines put back as they were in `original`. */
export function revertChunk(current: string, original: string, chunk: LineChunk): string {
  const now = splitLines(current)
  const before = splitLines(original).slice(chunk.fromA, chunk.toA)
  return [...now.slice(0, chunk.fromB), ...before, ...now.slice(chunk.toB)].join('\n')
}

/**
 * The same as `revertChunk`, as one edit to `current` that touches only the
 * chunk's lines, so an editor applying it keeps the caret and undo history.
 */
export function revertEdit(current: string, original: string, chunk: LineChunk): { from: number; to: number; insert: string } {
  const now = splitLines(current)
  const before = splitLines(original).slice(chunk.fromA, chunk.toA).join('\n')
  const starts: number[] = []
  let offset = 0
  for (const line of now) {
    starts.push(offset)
    offset += line.length + 1
  }
  const start = (line: number): number => starts[line]
  if (chunk.fromB === chunk.toB) {
    // Removed lines go back before the line now in their place, or after the last line.
    if (chunk.fromB < now.length) return { from: start(chunk.fromB), to: start(chunk.fromB), insert: `${before}\n` }
    return { from: current.length, to: current.length, insert: `\n${before}` }
  }
  if (chunk.fromA < chunk.toA) {
    return { from: start(chunk.fromB), to: start(chunk.toB - 1) + now[chunk.toB - 1].length, insert: before }
  }
  // Added lines go with one line break: their own, or the one before them at the end of the text.
  if (chunk.toB < now.length) return { from: start(chunk.fromB), to: start(chunk.toB), insert: '' }
  return { from: start(chunk.fromB) - 1, to: current.length, insert: '' }
}
