/**
 * Where a new card goes on a canvas (PROGRESS.md decision 200). Each card was put in the middle of the view, so
 * a second card added without panning covered the first: a note card's title was hidden under the text card
 * added after it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Note.md': '# Note\n\nIts text.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
/** The cards something else is drawn over, at their middle. */
const coveredCards = (): string[] =>
  evalIn(`[...document.querySelectorAll('.cnode')].filter((card) => {
    const box = card.getBoundingClientRect()
    return !card.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
  }).map((card) => card.textContent)`)

describe('a card added to a canvas (decision 200)', () => {
  it('leaves the cards already there in sight', async () => {
    ok(dir, 'run', 'view-canvas')
    ok(dir, 'click', 'text=New canvas')
    // A new board is named before it is made (decision 581).
    ok(dir, 'type', 'Placed\n')
    ok(dir, 'click', 'text=File card')
    ok(dir, 'type', 'Note')
    ok(dir, 'press', 'Enter')
    await until(() => evalIn<number>("document.querySelectorAll('.cnode').length"), (count) => count === 1)
    ok(dir, 'click', 'text=Text card')
    ok(dir, 'type', 'Second')
    ok(dir, 'press', 'Escape')
    await until(() => evalIn<number>("document.querySelectorAll('.cnode').length"), (count) => count === 2)
    expect(coveredCards()).toEqual([])
  })
})
