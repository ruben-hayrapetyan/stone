/**
 * A board's cards reached and used from the keyboard (PROGRESS.md decision 618, the fourth audit's settings-keys 1).
 * Tab went from the toolbar to four invisible "Connect from …" ports on every card, which took a drag only, and no
 * key reached, opened, edited or moved a card. Now the board is one Tab stop, on a card; the arrows go from card to card,
 * Shift and an arrow moves the card a step, Enter opens or edits it, and Delete removes it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, KEYS, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const card = (id: string, x: number, y: number, rest: Record<string, string>) => ({
  id,
  x,
  y,
  width: 200,
  height: 80,
  ...rest
})
const BOARD = {
  nodes: [
    card('first', 0, 0, { type: 'text', text: 'First card' }),
    card('second', 300, 0, { type: 'text', text: 'Second, with [a link](https://example.org)' }),
    card('note', 0, 200, { type: 'file', file: 'Note.md' }),
    card('page', 300, 200, { type: 'link', url: 'https://example.org' })
  ],
  edges: []
}

beforeAll(() => {
  writeVault(vault, { 'Board.canvas': JSON.stringify(BOARD), 'Note.md': '# Note\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Focused {
  card: string | null
  onBoard: boolean
  selected: string[]
  what: string
}
const focused = (): Focused =>
  ok(
    dir,
    'eval',
    `(() => {
      const el = document.activeElement
      return {
        card: el?.classList.contains('cnode') ? el.dataset.nodeId : null,
        onBoard: Boolean(el?.closest('.canvasview__surface')),
        selected: [...document.querySelectorAll('.cnode[data-selected="true"]')].map((c) => c.dataset.nodeId),
        what: el ? el.tagName + '.' + el.className : ''
      }
    })()`
  ).value
const cards = (): { id: string; x: number; text?: string }[] =>
  JSON.parse(fs.readFileSync(path.join(vault, 'Board.canvas'), 'utf8')).nodes

async function openBoard(): Promise<void> {
  ok(dir, 'run', 'view-canvas')
  const open = (): string => ok(dir, 'eval', "document.querySelector('.canvasview select')?.value ?? ''").value
  await until(open, (board) => board === 'Board.canvas')
  await until(() => ok(dir, 'eval', "document.querySelectorAll('.cnode').length").value, (n) => n === 4)
}

/** Tab from the window's top until the keys reach the board, and where they are then. */
function tabIntoBoard(): Focused {
  ok(dir, 'eval', 'document.activeElement?.blur(); 1')
  for (let i = 0; i < 40; i++) {
    ok(dir, 'press', 'Tab')
    const now = focused()
    if (now.onBoard) return now
  }
  throw new Error('Tab never reached the board')
}

/** The stops Tab makes on the board after the one the keys are on, before they leave it. */
function furtherStops(): string[] {
  const stops: string[] = []
  for (let i = 0; i < 40; i++) {
    ok(dir, 'press', 'Tab')
    const now = focused()
    if (!now.onBoard) break
    stops.push(now.what)
  }
  return stops
}

describe('a board’s cards from the keyboard (decision 618)', () => {
  it('is one Tab stop, on its top-left card, which it chooses, and no port or link in a card is a stop', async () => {
    await openBoard()
    expect(tabIntoBoard()).toMatchObject({ card: 'first', selected: ['first'] })
    expect(furtherStops()).toEqual([])
  })

  it('goes from card to card with the arrows, the way they point', () => {
    tabIntoBoard()
    const seen: (string | null)[] = []
    for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
      ok(dir, 'press', key)
      seen.push(focused().card)
    }
    expect(seen).toEqual(['second', 'page', 'note', 'first'])
    expect(focused().selected).toEqual(['first'])
  })

  it('writes in a text card on Enter, and gives the keys back to the card on Escape', async () => {
    tabIntoBoard()
    ok(dir, 'press', 'Enter')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', ', edited')
    ok(dir, 'press', 'Escape')
    await until(cards, (now) => now.find((c) => c.id === 'first')?.text === 'First card, edited', 10_000)
    expect(focused().card).toBe('first')
  })

  it('moves the card a step of the grid with Shift and an arrow, and removes it with Delete', async () => {
    tabIntoBoard()
    ok(dir, 'press', 'ArrowRight')
    ok(dir, 'press', 'Shift+ArrowRight')
    await until(cards, (now) => now.find((c) => c.id === 'second')?.x === 320, 10_000)
    ok(dir, 'press', 'Delete')
    await until(cards, (now) => !now.some((c) => c.id === 'second'), 10_000)
    expect(focused().card).not.toBeNull()
  })

  it('opens a note card’s note on Enter', async () => {
    tabIntoBoard()
    ok(dir, 'press', 'ArrowDown')
    expect(focused().card).toBe('note')
    ok(dir, 'press', 'Enter')
    await until(() => ok(dir, 'state').activeRelPath, (open) => open === 'Note.md', 10_000)
  })
})
