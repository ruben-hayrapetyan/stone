/**
 * A canvas saved by a tool that starts its files with a byte-order mark, as older Windows Notepad does, opens with
 * its cards and takes changes (PROGRESS.md decision 285). JSON refuses the mark, so the canvas opened empty, and
 * Stone refused every change to a file it could not read.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const BOARD = {
  nodes: [
    { id: 'idea', type: 'text', text: 'First idea', x: 0, y: 0, width: 250, height: 100 },
    { id: 'next', type: 'text', text: 'What follows', x: 400, y: 0, width: 250, height: 100 }
  ],
  edges: []
}

beforeAll(() => {
  writeVault(vault, { 'Note.md': '# Note\n', 'Board.canvas': '\uFEFF' + JSON.stringify(BOARD, null, 2) })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const cards = (): string[] => ok(dir, 'eval', `[...document.querySelectorAll('[data-node-id]')].map((card) => card.getAttribute('data-node-id')).sort()`).value as string[]
const onDisk = (): { nodes: { id: string }[] } => JSON.parse(fs.readFileSync(path.join(vault, 'Board.canvas'), 'utf8').replace(/^\uFEFF/, ''))

describe('a canvas that starts with a byte-order mark (decision 285)', () => {
  it('opens with its cards, and saves a change', async () => {
    ok(dir, 'run', 'view-canvas')
    expect(await until(cards, (shown) => shown.length === 2, 5000)).toEqual(['idea', 'next'])
    ok(dir, 'click', 'css=[data-node-id="next"]')
    ok(dir, 'press', 'Backspace')
    expect((await until(onDisk, (board) => board.nodes.length === 1, 5000)).nodes.map((node) => node.id)).toEqual(['idea'])
  })
})
