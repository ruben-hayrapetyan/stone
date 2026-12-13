/**
 * A canvas change is saved when the canvas is left right after it (PROGRESS.md decision 452). A canvas writes a
 * change 600 ms after the last one, so a drag does not write on every frame, and leaving the canvas view sooner threw
 * the waiting write away: a card dragged and the notes opened at once was back where it had been. Quitting soon after
 * lost it too. A note's typing was already written on leaving it and on quitting.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const CARD = '[data-node-id="card"] .cnode__title'

beforeAll(() => {
  const card = { id: 'card', type: 'file', file: 'Home.md', x: 0, y: 0, width: 280, height: 160 }
  const board = { nodes: [card], edges: [] }
  writeVault(vault, { 'Home.md': '# Home\n\nThe home note.\n', 'Board.canvas': JSON.stringify(board) })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The card as the board's file has it. */
const onDisk = (): { x: number; y: number } => {
  const text = fs.readFileSync(path.join(vault, 'Board.canvas'), 'utf8')
  return (JSON.parse(text) as { nodes: { x: number; y: number }[] }).nodes[0]
}

/** Drags the card by about 200 by 140 points on screen. */
async function dragCard(): Promise<void> {
  ok(dir, 'run', 'view-canvas')
  const box = await until(
    () => ok(dir, 'eval', `document.querySelector('${CARD}')?.getBoundingClientRect().toJSON() ?? null`).value,
    (rect) => rect !== null
  )
  ok(dir, 'drag', `css=${CARD}`, `${Math.round(box.x + 200)},${Math.round(box.y + 140)}`, '--steps', '6')
}

describe('a canvas change made just before the canvas is left (decision 452)', () => {
  it('is saved when the notes are opened at once', async () => {
    await dragCard()
    ok(dir, 'run', 'view-notes')
    const moved = await until(onDisk, (card) => card.x !== 0 || card.y !== 0, 3000).catch(() => onDisk())
    expect(moved).not.toEqual(expect.objectContaining({ x: 0, y: 0 }))
  })

  it('is saved when Stone quits at once', async () => {
    const before = onDisk()
    await dragCard()
    ctl(dir, 'quit')
    const after = onDisk()
    expect([after.x, after.y]).not.toEqual([before.x, before.y])
  })
})
