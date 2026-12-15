/**
 * The moves and renames Stone makes itself, counted while they are under way. Paths they remove are not deletions, and
 * a note's save waits for them: in a large vault one takes seconds, and a note saved meanwhile wrote its old path back
 * beside the moved note, as its tab followed only once the move answered (decision 615).
 */
export function createMoveGate() {
  let moves = 0
  const waiting: (() => void)[] = []
  return {
    /** Runs a move, counted as under way until it has ended, failed or not. */
    async during<T>(act: () => Promise<T>): Promise<T> {
      moves++
      try {
        return await act()
      } finally {
        moves--
        if (moves === 0) for (const done of waiting.splice(0)) done()
      }
    },
    underWay: (): boolean => moves > 0,
    /** Resolves once no move is under way. */
    settled: (): Promise<void> => (moves === 0 ? Promise.resolve() : new Promise((done) => waiting.push(done)))
  }
}
