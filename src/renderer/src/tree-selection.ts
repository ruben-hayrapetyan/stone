import type { TreeRow } from './lib/new-note-folder'

/**
 * The row last selected in the file tree: the one focused there, or the note
 * opened since. Kept outside the store because nothing is drawn from it; only
 * a new note asks where it should go.
 */
let selected: TreeRow | null = null

export function selectTreeRow(row: TreeRow | null): void {
  selected = row
}

export function treeSelection(): TreeRow | null {
  return selected
}
