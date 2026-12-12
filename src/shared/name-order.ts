/**
 * The order every list of notes and folders gives names, the tree's own: numbers by their value and case aside. The
 * Start page's notes for today, the folders "Move to" offers and the palette's ties compared names letter by letter,
 * so `Standup 10` came before `Standup 2` there and after it in the tree (decision 330).
 */

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

// A space sorts before a digit, so `Lecture 10` came before `Lecture1` and a
// folder of lectures read 10–28, then 1–9. Only a separator between a letter and
// a number is dropped: one between two numbers (`Part 1-2`) still divides them.
const SEPARATOR_BEFORE_NUMBER = /(?<=\p{L})[\s_-]+(?=\d)/gu

/** By name, numbers in counting order whether or not a space comes before them, and case aside. */
export function compareNames(a: string, b: string): number {
  return (
    collator.compare(a.replace(SEPARATOR_BEFORE_NUMBER, ''), b.replace(SEPARATOR_BEFORE_NUMBER, '')) ||
    collator.compare(a, b)
  )
}
