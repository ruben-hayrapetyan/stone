import { MapMode, StateField, type EditorState, type Text, type Transaction } from '@codemirror/state'
import { fenceField, fencesOf, type Fence } from './fence-index'

/**
 * Which code block is which while a note is edited (PROGRESS.md decision 154). A block's output used to be filed
 * under its place among the note's blocks, so a block added above moved every output below it down one. Each line
 * that opens or closes a fence now has an id, carried through every edit by where the line starts; a block's
 * output is filed under the id of its opening line. A block added or removed above another leaves that one's
 * output where it is, and a new block starts with none.
 *
 * A line deleted loses its id, and two edits delete a line that comes back (decision 691): moving a line, which
 * deletes the line below and writes it above, so a block moved past another took that one's output away; and undo,
 * which writes back what was deleted, so a block deleted and undone came back without its output. A fence line that
 * an edit moving lines deleted takes its id to the same line written elsewhere, and a block deleted is remembered a
 * while, so writing it back where it was gives it its id again.
 */

interface Filed {
  /** Where the line starts. */
  pos: number
  id: number
}

/** A block whose opening line was deleted: where it was and its text, from its opening line to its closing one. */
interface Removed {
  pos: number
  id: number
  text: string
}

export interface FenceIds {
  /** Every id still placed, including those of lines that are, for now, no fence. */
  filed: Filed[]
  byLine: Map<number, number>
  /** The id the next new fence line gets. */
  next: number
  /** The blocks deleted last, for an undo to write back. */
  removed: Removed[]
}

/** How many deleted blocks are remembered. */
const REMEMBERED = 32

/** How a fence line that needs an id can have back one an edit took. */
interface Returns {
  take(doc: Text, region: Fence, line: number): number | null
  /** The deleted blocks still remembered once the edit is filed, where they are now. */
  left(): Removed[]
}

function regionsOf(state: EditorState): readonly Fence[] {
  return (state.field(fenceField, false) ?? fencesOf(state.doc)).regions
}

/** A block's text from its opening line to its closing one, or to the note's end while it is not closed. */
function blockText(doc: Text, region: Fence): string {
  return doc.sliceString(doc.line(region.start).from, region.end === 0 ? doc.length : doc.line(region.end).to)
}

/** Whether an edit only moved lines: what it deleted and what it wrote are the same lines. */
function onlyMoves(tr: Transaction): boolean {
  const deleted: string[] = []
  const written: string[] = []
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, text) => {
    deleted.push(tr.startState.doc.sliceString(fromA, toA))
    written.push(text.toString())
  })
  const lines = (parts: string[]): string[] => parts.join('\n').split('\n').filter((line) => line !== '').sort()
  const out = lines(deleted)
  const back = lines(written)
  return out.length > 0 && out.length === back.length && out.every((line, i) => line === back[i])
}

function returnsOf(tr: Transaction, gone: Filed[], removed: Removed[]): Returns {
  const old = tr.startState
  const moved = new Map<string, number[]>()
  if (onlyMoves(tr)) {
    for (const { pos, id } of gone) {
      const text = old.doc.lineAt(pos).text
      moved.set(text, [...(moved.get(text) ?? []), id])
    }
  }
  const ranges: { fromA: number; toA: number; fromB: number; toB: number }[] = []
  tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => ranges.push({ fromA, toA, fromB, toB }))
  const taken = new Set<number>()
  let waiting = removed

  return {
    take(doc, region, line) {
      const fromMove = moved.get(doc.line(line).text)?.shift()
      if (fromMove !== undefined) {
        taken.add(fromMove)
        return fromMove
      }
      if (line !== region.start) return null
      // Written back by this edit where the block was, as it was.
      const from = doc.line(line).from
      const text = blockText(doc, region)
      const back = waiting.find(
        (block) =>
          block.text === text &&
          ranges.some((c) => c.fromB <= from && from <= c.toB && c.fromA <= block.pos && block.pos <= c.toA)
      )
      if (!back) return null
      waiting = waiting.filter((block) => block !== back)
      return back.id
    },
    left() {
      const blocks = regionsOf(old)
      const deleted = gone.flatMap(({ pos, id }) => {
        const region = blocks.find((one) => one.start === old.doc.lineAt(pos).number)
        if (!region || taken.has(id)) return []
        return [{ pos: tr.changes.mapPos(pos, -1), id, text: blockText(old.doc, region) }]
      })
      const kept = waiting.map((block) => ({ ...block, pos: tr.changes.mapPos(block.pos, -1) }))
      return [...kept, ...deleted].slice(-REMEMBERED)
    }
  }
}

/**
 * The fence lines' ids: one carried to the line, else one an edit took back, else a new one, kept with the ids no
 * line has now. Closing lines are kept too: while a block is typed above another, that one's opening line closes the
 * new one.
 */
function file(state: EditorState, carried: Filed[], next: number, returns: Returns | null): FenceIds {
  const doc = state.doc
  const onLine = new Map<number, number>()
  for (const { pos, id } of carried) {
    const line = doc.lineAt(pos).number
    if (!onLine.has(line)) onLine.set(line, id)
  }
  const filed = [...carried]
  const byLine = new Map<number, number>()
  for (const region of regionsOf(state)) {
    for (const line of region.end === 0 ? [region.start] : [region.start, region.end]) {
      let id = onLine.get(line)
      if (id === undefined) {
        id = returns?.take(doc, region, line) ?? next++
        filed.push({ pos: doc.line(line).from, id })
      }
      byLine.set(line, id)
    }
  }
  return { filed, byLine, next, removed: returns ? returns.left() : [] }
}

export const fenceIdField = StateField.define<FenceIds>({
  create(state) {
    return file(state, [], 0, null)
  },
  update(ids, tr) {
    if (!tr.docChanged) return ids
    // An id goes when the character after it is deleted. Text typed at a line's start goes in front of it, so a
    // block typed above another leaves that one's id where it was, even while the typing has run into its line.
    const carried: Filed[] = []
    const gone: Filed[] = []
    for (const entry of ids.filed) {
      const at = tr.changes.mapPos(entry.pos, 1, MapMode.TrackAfter)
      if (at === null) gone.push(entry)
      else carried.push({ pos: at, id: entry.id })
    }
    return file(tr.state, carried, ids.next, returnsOf(tr, gone, ids.removed))
  }
})

/** The id of the fence line `line`, or null when it is none or the editor does not keep ids. */
export function fenceIdAt(state: EditorState, line: number): number | null {
  return state.field(fenceIdField, false)?.byLine.get(line) ?? null
}
