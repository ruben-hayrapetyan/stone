/**
 * Work through a list with at most so many pieces under way, the answers in the list's order. Reading a vault's
 * notes one after another left the disk idle while each was parsed, and the parser idle while each was read
 * (decision 661).
 */
export async function fewAtATime<T, R>(
  items: readonly T[],
  atOnce: number,
  work: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const answers: R[] = new Array<R>(items.length)
  let next = 0
  const takeTurns = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++
      answers[index] = await work(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, takeTurns))
  return answers
}
