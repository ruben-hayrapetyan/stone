import { MapMode, StateField, type EditorState, type Text } from '@codemirror/state'
import { fenceField, fencesOf } from './fence-index'

/**
 * Which code block is which while a note is edited (PROGRESS.md decision 154). A block's output used to be filed
 * under its place among the note's blocks, so a block added above moved every output below it down one. Each line
 * that opens or closes a fence now has an id, carried through every edit by where the line starts; a block's
 * output is filed under the id of its opening line. A block added or removed above another leaves that one's
 * output where it is, and a new block starts with none.
 */

interface Filed {
  /** Where the line starts. */
  pos: number
  id: number
}

export interface FenceIds {
  /** Every id still placed, including those of lines that are, for now, no fence. */
  filed: Filed[]
  byLine: Map<number, number>
  /** The id the next new fence line gets. */
  next: number
}

/** Closing lines are kept too: while a block is typed above another, that one's opening line closes the new one. */
function markLines(state: EditorState): number[] {
  const index = state.field(fenceField, false) ?? fencesOf(state.doc)
  return index.regions.flatMap((region) => (region.end === 0 ? [region.start] : [region.start, region.end]))
}

/** The fence lines' ids: one carried to the line, else a new one, kept with the ids no line has now. */
function file(doc: Text, lines: number[], carried: Filed[], next: number): FenceIds {
  const onLine = new Map<number, number>()
  for (const { pos, id } of carried) {
    const line = doc.lineAt(pos).number
    if (!onLine.has(line)) onLine.set(line, id)
  }
  const filed = [...carried]
  const byLine = new Map<number, number>()
  for (const line of lines) {
    let id = onLine.get(line)
    if (id === undefined) {
      id = next++
      filed.push({ pos: doc.line(line).from, id })
    }
    byLine.set(line, id)
  }
  return { filed, byLine, next }
}

export const fenceIdField = StateField.define<FenceIds>({
  create(state) {
    return file(state.doc, markLines(state), [], 0)
  },
  update(ids, tr) {
    if (!tr.docChanged) return ids
    // An id goes when the character after it is deleted. Text typed at a line's start goes in front of it, so a
    // block typed above another leaves that one's id where it was, even while the typing has run into its line.
    const carried = ids.filed.flatMap(({ pos, id }) => {
      const at = tr.changes.mapPos(pos, 1, MapMode.TrackAfter)
      return at === null ? [] : [{ pos: at, id }]
    })
    return file(tr.state.doc, markLines(tr.state), carried, ids.next)
  }
})

/** The id of the fence line `line`, or null when it is none or the editor does not keep ids. */
export function fenceIdAt(state: EditorState, line: number): number | null {
  return state.field(fenceIdField, false)?.byLine.get(line) ?? null
}
