/**
 * Moving a group on a canvas carries the cards inside it, as Obsidian does, each keeping its place in the group
 * (PROGRESS.md decision 326). Only the group's frame moved, and the cards it held were left behind.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const BOARD = {
  nodes: [
    { id: 'plan', type: 'group', label: 'Plan', x: 0, y: 0, width: 400, height: 300 },
    { id: 'inside', type: 'text', text: 'Inside', x: 43, y: 67, width: 120, height: 60 },
    { id: 'away', type: 'text', text: 'Away', x: 600, y: 0, width: 120, height: 60 }
  ],
  edges: []
}
const TITLE = '[data-node-id="plan"] .cnode__title'

beforeAll(() => {
  writeVault(vault, { 'Board.canvas': JSON.stringify(BOARD) })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

type Card = { id: string; x: number; y: number }
const cards = (): Record<string, Card> => {
  const saved = JSON.parse(fs.readFileSync(path.join(vault, 'Board.canvas'), 'utf8')) as { nodes: Card[] }
  return Object.fromEntries(saved.nodes.map((node) => [node.id, node]))
}
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('moving a group (decision 326)', () => {
  it('carries the cards inside it, each in its place, and leaves the rest', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => evalIn<boolean>(`document.querySelector('${TITLE}') !== null`), Boolean, 15_000)
    const at = evalIn<{ x: number; y: number }>(`(() => {
      const r = document.querySelector('${TITLE}').getBoundingClientRect()
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
    })()`)
    ok(dir, 'drag', `css=${TITLE}`, `${at.x + 120},${at.y + 80}`, '--steps', '8')
    const moved = await until(cards, (now) => now.plan.x !== 0 || now.plan.y !== 0, 10_000)
    expect({ x: moved.inside.x - moved.plan.x, y: moved.inside.y - moved.plan.y }).toEqual({ x: 43, y: 67 })
    expect({ x: moved.away.x, y: moved.away.y }).toEqual({ x: 600, y: 0 })
  })
})
