import { Change, diff } from '@codemirror/merge'
import { lineDiff, splitLines, type LineChunk } from '@shared/line-changes'

/**
 * The comparison's changes, made from the gutter's (decision 174). The comparison found its own with a diff of
 * characters, which could match text across lines, so a change the gutter marked once could show as two, or two as
 * one, and the bar's count and the marks disagreed. Each line chunk the gutter marks is a change here. Where it
 * pairs changed lines one to one, the characters of each pair are compared, so the words that changed in a line
 * are the ones marked; the library still shows as one the changes only a blank line apart (decision 165).
 */
export function lineAlignedChanges(a: string, b: string): readonly Change[] {
  const startsA = lineStarts(a)
  const startsB = lineStarts(b)
  const linesA = splitLines(a)
  const linesB = splitLines(b)
  return lineDiff(a, b).flatMap((chunk) => {
    if (pairsChangedLines(chunk, linesA, linesB)) {
      return range(chunk.fromA, chunk.toA).flatMap((lineA, i) => {
        const [atA, atB] = [startsA[lineA], startsB[chunk.fromB + i]]
        return diff(linesA[lineA], linesB[chunk.fromB + i]).map(
          (change) => new Change(change.fromA + atA, change.toA + atA, change.fromB + atB, change.toB + atB)
        )
      })
    }
    // Lines added or removed at the very end have the newline before them to take in: the last line of the
    // shorter text has none after it.
    const back = chunk.fromA === linesA.length || chunk.fromB === linesB.length ? 1 : 0
    return [
      new Change(
        Math.min(startsA[chunk.fromA] - back, a.length),
        Math.min(startsA[chunk.toA], a.length),
        Math.min(startsB[chunk.fromB] - back, b.length),
        Math.min(startsB[chunk.toB], b.length)
      )
    ]
  })
}

/**
 * A chunk whose lines pair one to one and differ in every pair. A pair the same in both would leave a whole line
 * unchanged inside the chunk, and the library would show the chunk as two.
 */
function pairsChangedLines(chunk: LineChunk, linesA: string[], linesB: string[]): boolean {
  if (chunk.toA - chunk.fromA !== chunk.toB - chunk.fromB) return false
  return range(chunk.fromA, chunk.toA).every((lineA, i) => linesA[lineA] !== linesB[chunk.fromB + i])
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from }, (_, i) => from + i)
}

/** Where each line starts, and one more past the end as though the text ended in a newline. */
function lineStarts(text: string): number[] {
  const starts = [0]
  for (const line of splitLines(text)) starts.push(starts[starts.length - 1] + line.length + 1)
  return starts
}
