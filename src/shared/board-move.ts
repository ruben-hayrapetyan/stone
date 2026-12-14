/**
 * A list property after its card is dragged from one board column to another (third audit, canvas-views 1). A board
 * puts a note in a column for each value of its list, so a card dragged out of one column moves that value alone, in
 * its place; the whole list was written as the column dropped on, and `[design, research]` became `[ops]`. Dropped
 * on "No value", the value moved is taken out.
 */
export function movedList(values: readonly string[], from: string, to: string): string[] {
  const moved = values.flatMap((value) => (value !== from ? [value] : to ? [to] : []))
  if (to && !moved.includes(to)) moved.push(to)
  return moved.filter((value, index) => moved.indexOf(value) === index)
}
