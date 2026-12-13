/**
 * A canvas deleted outside Stone while it is open is not made again by a change made to it (PROGRESS.md decision
 * 455). Deleted by a sync or in Finder, the board was written back by the next card moved, undoing the deletion. The
 * change is now refused, saying why. A note deleted while open was already held back this way.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const file = path.join(vault, 'Board.canvas')
const CARD = '[data-node-id="card"] .cnode__title'

beforeAll(() => {
  const card = { id: 'card', type: 'file', file: 'Home.md', x: 0, y: 0, width: 280, height: 160 }
  const board = JSON.stringify({ nodes: [card], edges: [] })
  writeVault(vault, { 'Home.md': '# Home\n\nThe home note.\n', 'Board.canvas': board })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'run', 'view-canvas')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const shown = (): string => ok(dir, 'eval', "document.querySelector('.canvasview')?.innerText ?? ''").value as string
const toasts = (): string[] => (ok(dir, 'state', 'toasts').toasts as Array<{ message: string }>).map((t) => t.message)

describe('an open canvas deleted outside Stone (decision 455)', () => {
  it('is not made again by a card moved after, and the move says why it was not saved', async () => {
    await until(shown, (text) => text.includes('The home note.'))
    fs.rmSync(file)
    await new Promise((resolve) => setTimeout(resolve, 1500))
    const box = ok(dir, 'eval', `document.querySelector('${CARD}').getBoundingClientRect().toJSON()`).value
    ok(dir, 'drag', `css=${CARD}`, `${Math.round(box.x + 200)},${Math.round(box.y + 140)}`, '--steps', '6')
    await until(toasts, (messages) => messages.some((message) => message.includes('is no longer on disk')), 4000)
    expect(fs.existsSync(file)).toBe(false)
  })
})
