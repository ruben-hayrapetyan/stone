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

/**
 * The shortest set of line changes from `a` to `b` (Myers' algorithm), after
 * the lines both share at the start and end are set aside.
 */
export function lineDiff(a: string, b: string): LineChunk[] {
  const left = splitLines(a)
  const right = splitLines(b)
  let start = 0
  while (start < left.length && start < right.length && left[start] === right[start]) start++
  let endA = left.length
  let endB = right.length
  while (endA > start && endB > start && left[endA - 1] === right[endB - 1]) {
    endA--
    endB--
  }
  const same = shortestPath(left.slice(start, endA), right.slice(start, endB))
  return chunksBetween(same, endA - start, endB - start).map((chunk) => ({
    fromA: chunk.fromA + start,
    toA: chunk.toA + start,
    fromB: chunk.fromB + start,
    toB: chunk.toB + start
  }))
}

/** The pairs of equal lines on one shortest edit path, as [lineInA, lineInB], in order. */
function shortestPath(a: string[], b: string[]): [number, number][] {
  const max = a.length + b.length
  const offset = max + 1
  const furthest = new Array<number>(2 * max + 3).fill(0)
  const trace: number[][] = []
  let done = max === 0
  for (let d = 0; d <= max && !done; d++) {
    trace.push(furthest.slice())
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && furthest[offset + k - 1] < furthest[offset + k + 1])
      let x = down ? furthest[offset + k + 1] : furthest[offset + k - 1] + 1
      let y = x - k
      while (x < a.length && y < b.length && a[x] === b[y]) {
        x++
        y++
      }
      furthest[offset + k] = x
      if (x >= a.length && y >= b.length) {
        done = true
        break
      }
    }
  }
  const pairs: [number, number][] = []
  let x = a.length
  let y = b.length
  // Step 0 is never walked back through: the lines both texts start with were
  // set aside, so the path leaves the corner with an edit, not a run of equal lines.
  for (let d = trace.length - 1; d > 0 && (x > 0 || y > 0); d--) {
    const before = trace[d]
    const k = x - y
    const down = k === -d || (k !== d && before[offset + k - 1] < before[offset + k + 1])
    const prevK = down ? k + 1 : k - 1
    const prevX = before[offset + prevK]
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) {
      x--
      y--
      pairs.push([x, y])
    }
    x = prevX
    y = prevY
  }
  return pairs.reverse()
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
