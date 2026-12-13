/**
 * A board changed on disk while a card moved in Stone waited to be written keeps that change, as a conflict copy
 * beside it, and Stone says so (PROGRESS.md decision 465). The move's write went over it with nothing said.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const file = path.join(vault, 'Race.canvas')
const CARD = '[data-node-id="mine"]'

type Board = { nodes: Array<{ id: string; x: number; y: number }>; edges: unknown[] }
const read = (name: string): Board => JSON.parse(fs.readFileSync(path.join(vault, name), 'utf8')) as Board

beforeAll(() => {
  const mine = { id: 'mine', type: 'text', text: 'Mine', x: 0, y: 0, width: 250, height: 100 }
  writeVault(vault, { 'Home.md': '# Home\n', 'Race.canvas': JSON.stringify({ nodes: [mine], edges: [] }) })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'run', 'view-canvas')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a board changed on disk while a card moved in Stone waits to be written (decision 465)', () => {
  it('keeps the change in a conflict copy, saves the move, and says so', async () => {
    await until(() => ok(dir, 'eval', `!!document.querySelector('${CARD}')`).value, Boolean)
    const box = ok(dir, 'eval', `document.querySelector('${CARD}').getBoundingClientRect().toJSON()`).value
    ok(dir, 'drag', `css=${CARD}`, `${Math.round(box.x + 200)},${Math.round(box.y + 140)}`, '--steps', '6')
    const theirs = { id: 'theirs', type: 'text', text: 'From a sync', x: 400, y: 0, width: 250, height: 100 }
    const before = read('Race.canvas')
    fs.writeFileSync(file, JSON.stringify({ ...before, nodes: [...before.nodes, theirs] }))
    const copies = await until(
      () => fs.readdirSync(vault).filter((name) => name.startsWith('Race (conflict')),
      (names) => names.length === 1,
      8000
    )
    expect(read(copies[0]).nodes.map((node) => node.id)).toEqual(['mine', 'theirs'])
    const board = await until(() => read('Race.canvas'), (next) => next.nodes[0].x !== 0 || next.nodes[0].y !== 0)
    expect(board.nodes.map((node) => node.id)).toEqual(['mine'])
    const toasts = JSON.stringify(ok(dir, 'state', 'toasts'))
    expect(toasts).toContain('“Race.canvas” was changed outside Stone while you were editing it.')
  })
})
