/**
 * The canvas, driven through the real app. Delete or Backspace on a selected
 * card removed it and the lines that touched it, with nothing to bring them
 * back, so a card's text was lost to one stray key (PROGRESS.md decision 181).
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
  edges: [{ id: 'link', fromNode: 'idea', fromSide: 'right', toNode: 'next', toSide: 'left' }]
}

beforeAll(() => {
  writeVault(vault, { 'Note.md': '# Note\n', 'Board.canvas': JSON.stringify(BOARD, null, 2) })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Board {
  nodes: { id: string; text?: string }[]
  edges: { id: string }[]
}

const board = (): Board => JSON.parse(fs.readFileSync(path.join(vault, 'Board.canvas'), 'utf8')) as Board
const ids = (items: { id: string }[]): string[] => items.map((item) => item.id).sort()

describe('the canvas', () => {
  it('brings back a deleted card and its lines from the toast’s Undo (decision 181)', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => ok(dir, 'eval', `document.querySelector('[data-node-id="next"]') !== null`).value, Boolean)
    ok(dir, 'click', 'css=[data-node-id="next"]')
    ok(dir, 'press', 'Backspace')
    await until(board, (now) => now.nodes.length === 1, 10_000)
    expect(board().edges).toEqual([])

    ok(dir, 'click', 'css=.toasts > .toast:last-child >> text=Undo')
    const back = await until(board, (now) => now.nodes.length === 2, 10_000)
    expect(ids(back.nodes)).toEqual(['idea', 'next'])
    expect(back.nodes.find((node) => node.id === 'next')?.text).toBe('What follows')
    expect(ids(back.edges)).toEqual(['link'])
  })
})
