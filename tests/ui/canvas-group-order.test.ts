/**
 * A canvas draws a group beneath the cards it holds, whatever their order in its file (PROGRESS.md decision 327). A
 * group listed after its cards, as one made around them is, covered them and took their clicks.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const BOARD = {
  nodes: [
    { id: 'inside', type: 'text', text: 'Inside', x: 40, y: 60, width: 120, height: 60 },
    { id: 'plan', type: 'group', label: 'Plan', x: 0, y: 0, width: 400, height: 300 }
  ],
  edges: []
}

beforeAll(() => {
  writeVault(vault, { 'Board.canvas': JSON.stringify(BOARD) })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a group listed after the card it holds (decision 327)', () => {
  it('is drawn beneath it, so the card is what its middle shows', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => evalIn<number>("document.querySelectorAll('.cnode').length"), (count) => count === 2, 15_000)
    const hit = evalIn<string | null>(`(() => {
      const r = document.querySelector('[data-node-id="inside"]').getBoundingClientRect()
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return at?.closest('[data-node-id]')?.getAttribute('data-node-id') ?? null
    })()`)
    expect(hit).toBe('inside')
  })
})
