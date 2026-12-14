/**
 * A board opens with its cards in view (PROGRESS.md decision 431). Every board opened at the origin at full size, so
 * one from Obsidian whose cards lay above and left of the origin opened on an empty screen, and a board switched to
 * kept the last one's pan.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const text = (id: string, x: number, y: number) => ({ id, type: 'text', text: id, x, y, width: 240, height: 120 })

beforeAll(() => {
  const far = { nodes: [text('north', -1600, -900), text('west', -1900, -700)], edges: [] }
  // Wider than the screen at full size, narrower than it at the least zoom.
  const wide = { nodes: [text('left', -1000, 0), text('right', 1000, 0)], edges: [] }
  writeVault(vault, {
    'Far.canvas': JSON.stringify(far, null, '\t'),
    'Wide.canvas': JSON.stringify(wide, null, '\t')
  })
  // The newest board opens first. Written a millisecond apart, Wide was the newer and opened first now and then.
  const later = new Date(Date.now() + 60_000)
  fs.utimesSync(path.join(vault, 'Far.canvas'), later, later)
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'run', 'view-canvas')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The board shown, and which of its cards lie wholly on the canvas's surface. */
const shown = (): { board: string; cards: string[] } =>
  ok(
    dir,
    'eval',
    `(() => {
      const surface = document.querySelector('.canvasview__surface').getBoundingClientRect()
      const inside = (box) => box.left >= surface.left && box.top >= surface.top && box.right <= surface.right
        && box.bottom <= surface.bottom
      const cards = [...document.querySelectorAll('[data-node-id]')]
        .filter((card) => inside(card.getBoundingClientRect()))
        .map((card) => card.getAttribute('data-node-id'))
      return { board: document.querySelector('.canvasview select')?.value ?? '', cards }
    })()`
  ).value as { board: string; cards: string[] }

describe('a board opens with its cards in view (decision 431)', () => {
  it('shows the cards of a board that lies above and left of the origin', async () => {
    const view = await until(shown, (found) => found.board === 'Far.canvas', 15_000)
    expect(view.cards.sort()).toEqual(['north', 'west'])
  })

  it('zooms out to show both ends of a wide board switched to', async () => {
    ok(dir, 'eval', `(() => {
      const select = document.querySelector('.canvasview select')
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'Wide.canvas')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    const view = await until(shown, (found) => found.board === 'Wide.canvas' && found.cards.length > 0, 15_000)
    expect(view.cards.sort()).toEqual(['left', 'right'])
    const zoom = ok(dir, 'eval', `document.querySelector('.canvasview__zoom').textContent`).value as string
    expect(Number.parseInt(zoom)).toBeLessThan(100)
  })
})
