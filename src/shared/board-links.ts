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

const boardName = (relPath: string): string => relPath.slice(relPath.lastIndexOf('/') + 1).replace(/\.canvas$/i, '')

/**
 * A board's name in the canvas view's list, with its folder beside it when another board has the name, "Vault root"
 * for one at the top, as the trash tells two notes of one name apart (decisions 511 and 583).
 */
export function boardChoiceLabel(relPath: string, boards: string[]): string {
  const name = boardName(relPath)
  const shared = boards.some((board) => board !== relPath && boardName(board) === name)
  if (!shared) return name
  const folder = relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : 'Vault root'
  return `${name} — ${folder}`
}

export const noBoardMessage = (name: string): string => `No board named "${name.slice(name.lastIndexOf('/') + 1)}".`
