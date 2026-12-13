/**
 * An open canvas shows a change made to its file outside Stone, and keeps it (PROGRESS.md decision 453). A board was
 * read once, when it was opened, so a card added by a sync or by another app while it was open did not appear, and
 * the next change made in Stone wrote the board as Stone had it over the file, and the card was gone. A note open
 * while it changes on disk was already read again.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const file = path.join(vault, 'Board.canvas')
const CARD = '[data-node-id="card"] .cnode__title'

type Board = { nodes: Array<{ id: string; x: number; y: number }>; edges: unknown[] }
const onDisk = (): Board => JSON.parse(fs.readFileSync(file, 'utf8')) as Board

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

describe('an open canvas whose file changes outside Stone (decision 453)', () => {
  it('shows a card added to the file', async () => {
    await until(shown, (text) => text.includes('The home note.'))
    const board = onDisk()
    const added = { id: 'added', type: 'text', text: 'Added by a sync', x: 0, y: 400, width: 250, height: 100 }
    fs.writeFileSync(file, JSON.stringify({ ...board, nodes: [...board.nodes, added] }))
    await until(shown, (text) => text.includes('Added by a sync'), 8000)
  })

  it('keeps that card when a change is then made in Stone', async () => {
    const box = ok(dir, 'eval', `document.querySelector('${CARD}').getBoundingClientRect().toJSON()`).value
    ok(dir, 'drag', `css=${CARD}`, `${Math.round(box.x + 200)},${Math.round(box.y + 140)}`, '--steps', '6')
    const board = await until(onDisk, (next) => next.nodes[0].x !== 0 || next.nodes[0].y !== 0, 3000)
    expect(board.nodes.map((node) => node.id)).toEqual(['card', 'added'])
  })
})
