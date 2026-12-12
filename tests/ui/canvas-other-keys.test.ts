/**
 * Saving a canvas keeps every key its file holds beside its cards and arrows (PROGRESS.md decision 320). The first
 * change wrote the cards and arrows alone, so a plugin's `metadata` was lost.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const METADATA = { version: '1.0-1.0', frontmatter: { tags: ['plan'] } }
const BOARD = {
  nodes: [
    { id: 'keep', type: 'text', text: 'Keep me', x: 0, y: 0, width: 200, height: 80 },
    { id: 'drop', type: 'text', text: 'Drop me', x: 300, y: 0, width: 200, height: 80 }
  ],
  edges: [],
  metadata: METADATA
}

beforeAll(() => {
  writeVault(vault, { 'Board.canvas': JSON.stringify(BOARD, null, 2) })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const board = (): { nodes: { id: string }[]; metadata?: unknown } =>
  JSON.parse(fs.readFileSync(path.join(vault, 'Board.canvas'), 'utf8'))

describe('saving a canvas (decision 320)', () => {
  it('keeps the metadata its file held when a card is removed', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => ok(dir, 'eval', `document.querySelector('[data-node-id="drop"]') !== null`).value, Boolean, 15_000)
    ok(dir, 'click', 'css=[data-node-id="drop"]')
    ok(dir, 'press', 'Backspace')
    const saved = await until(board, (now) => now.nodes.length === 1, 10_000)
    expect(saved.metadata).toEqual(METADATA)
  })
})
