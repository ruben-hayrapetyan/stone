import { fuzzyWords } from './fuzzy'
import { folderOf, treeLabel } from './tree-label'
import { compareNames } from '@shared/name-order'

export interface NoteToPick {
  relPath: string
  /** The name the tree shows: the file name, or a daily note's date. */
  name: string
  /** '' at the vault's root. */
  folder: string
}

/**
 * The notes a picker offers for what was typed, best first (decision 182).
 * Matched on the name and on the whole path, as quick open does, so typing a
 * folder finds its notes, but a name match counts for more.
 */
export function notesToPick(relPaths: readonly string[], query: string, limit: number): NoteToPick[] {
  const scored = relPaths.flatMap((relPath) => {
    const name = treeLabel(relPath)
    const byName = fuzzyWords(query, name)
    const byPath = fuzzyWords(query, relPath)
    if (!byName && !byPath) return []
    const score = Math.max(byName ? byName.score + 12 : -Infinity, byPath ? byPath.score : -Infinity)
    return [{ relPath, name, folder: folderOf(relPath), score }]
  })
  scored.sort((a, b) => b.score - a.score || compareNames(a.name, b.name) || a.relPath.localeCompare(b.relPath))
  return scored.slice(0, limit).map(({ relPath, name, folder }) => ({ relPath, name, folder }))
}
