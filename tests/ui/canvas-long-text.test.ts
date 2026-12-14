/**
 * A long text card scrolls under the wheel (PROGRESS.md decision 587, the third audit's canvas-views 23). A card of
 * fifteen lines a hundred pixels high showed four, and the rest could not be reached without resizing it; the wheel
 * over it moved the board.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const lines = Array.from({ length: 15 }, (_, i) => `Line ${i + 1}`).join('\n')

beforeAll(() => {
  writeVault(vault, {
    'Board.canvas': JSON.stringify({
      nodes: [{ id: 'long', type: 'text', text: lines, x: 0, y: 0, width: 220, height: 100 }],
      edges: []
    })
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const TEXT = '[data-node-id="long"] .cnode__text'
const scrolled = (): number => evalIn<number>(`document.querySelector('${TEXT}')?.scrollTop ?? -1`)
const board = (): string => evalIn<string>("getComputedStyle(document.querySelector('.canvasview__world')).transform")

describe('a long text card (third audit, canvas-views 23)', () => {
  it('scrolls its text under the wheel, and the board stays put', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(scrolled, (top) => top === 0, 15_000)
    const before = board()
    ok(dir, 'scroll', `css=${TEXT}`, '120')
    expect(await until(scrolled, (top) => top > 0, 3000).catch(scrolled)).toBeGreaterThan(0)
    expect(board()).toBe(before)
  })

  it('leaves the wheel to the board once its text is at the end', async () => {
    const toEnd = `(() => { const text = document.querySelector('${TEXT}'); text.scrollTop = text.scrollHeight })()`
    evalIn(`${toEnd}; true`)
    const before = board()
    ok(dir, 'scroll', `css=${TEXT}`, '40')
    expect(await until(board, (now) => now !== before, 3000).catch(board)).not.toBe(before)
  })
})
