/** A note or folder moved or renamed in the vault, as both processes follow it. */
export type Move = { kind: 'note' | 'folder'; from: string; to: string }

/** Where a path ends up after a move: the moved note itself, or anything inside the moved folder. */
export function movePath(move: Move): (relPath: string) => string {
  if (move.kind === 'note') return (relPath) => (relPath === move.from ? move.to : relPath)
  const prefix = `${move.from}/`
  return (relPath) => (relPath.startsWith(prefix) ? `${move.to}/${relPath.slice(prefix.length)}` : relPath)
}
