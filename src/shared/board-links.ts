/** A link names a board by its `.canvas` (decision 485); `Node.js`, `Plan.md` or `paper.pdf` names something else. */
export const isBoardName = (name: string): boolean => /\.canvas$/i.test(name)

const depth = (relPath: string): number => relPath.split('/').length

/**
 * The vault path of the board a link names, found as a note's is: by its path from the vault's root, or by the end of
 * a longer path, the one nearest the root first (decision 485). Null when no board has it.
 */
export function boardFor(name: string, boards: string[]): string | null {
  const wanted = name.replace(/^\/+/, '').toLowerCase()
  const named = boards.filter((board) => {
    const lower = board.toLowerCase()
    return lower === wanted || lower.endsWith(`/${wanted}`)
  })
  named.sort((a, b) => depth(a) - depth(b) || a.localeCompare(b))
  return named[0] ?? null
}

export const noBoardMessage = (name: string): string => `No board named "${name.slice(name.lastIndexOf('/') + 1)}".`
