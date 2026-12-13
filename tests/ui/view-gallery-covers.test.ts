/**
 * A gallery card's cover spans the card (PROGRESS.md decision 425). Each card is a button, which Chromium's own style
 * lays out from the start, so the cover took only its padding: a 16-pixel strip at the card's left, and a note's
 * cover colour showed as a sliver.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Trips/Oslo.md': '---\ncover: sky\n---\n\nFjords.\n',
    'Trips/Rome.md': '# Rome\n\nRuins.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const view = JSON.stringify({
  id: 'trips',
  name: 'Trips',
  icon: '',
  kind: 'gallery',
  source: 'notes',
  folder: 'Trips',
  filters: [],
  sorts: [],
  groupBy: null,
  columns: []
})

/** Each card's width beside its cover's. */
const widths = (): [number, number][] =>
  ok(
    dir,
    'eval',
    `[...document.querySelectorAll('.gallery__card')].map((card) =>
      [card.clientWidth, card.querySelector('.gallery__cover').getBoundingClientRect().width])`
  ).value as [number, number][]

describe("a gallery card's cover (decision 425)", () => {
  it('spans the card, with a cover colour or without', async () => {
    ok(dir, 'call', 'saveView', view)
    ok(dir, 'run', 'view-views')
    const cards = await until(widths, (found) => found.length === 2, 15_000)
    // The card's inside width, which the browser gives in whole pixels, so within one of the cover's.
    for (const [card, cover] of cards) expect(Math.abs(cover - card)).toBeLessThan(1)
  })
})
