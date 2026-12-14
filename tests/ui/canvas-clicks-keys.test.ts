/**
 * A board is written only when it changes, and a key pressed in a dialog stays there (third audit, canvas-views 6 and
 * 10). A click on a card, which moves nothing, rewrote the board's file, Obsidian's layout and all; and Backspace on a
 * Settings button deleted the card selected on the board behind it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

// As Obsidian writes a board: tabs, and a card a line.
const BOARD = [
  '{',
  '\t"nodes":[',
  '\t\t{"id":"one","type":"text","text":"Work board","x":0,"y":0,"width":260,"height":100},',
  '\t\t{"id":"two","type":"text","text":"Second","x":400,"y":0,"width":260,"height":100}',
  '\t],',
  '\t"edges":[]',
  '}'
].join('\n')

beforeAll(() => {
  writeVault(vault, { 'Obsidian.canvas': BOARD })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const onDisk = (): string => fs.readFileSync(path.join(vault, 'Obsidian.canvas'), 'utf8')
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

describe('a board clicked and keys pressed over it (third audit, canvas-views 6 and 10)', () => {
  it('is not written by a click on a card', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => evalIn<boolean>("document.querySelector('[data-node-id=\"one\"]') !== null"), Boolean, 15_000)
    ok(dir, 'click', 'css=[data-node-id="one"] .cnode__text')
    // A board's change is written 600 ms after it.
    await pause(1500)
    expect(onDisk()).toBe(BOARD)
  })

  it('keeps its selected card when Backspace is pressed in Settings', async () => {
    ok(dir, 'click', 'css=[data-node-id="two"] .cnode__text')
    ok(dir, 'run', 'settings')
    await until(() => evalIn<boolean>("document.querySelector('[role=\"dialog\"]') !== null"), Boolean)
    ok(dir, 'press', 'Tab')
    ok(dir, 'press', 'Backspace')
    await pause(1500)
    expect(evalIn<string[]>("[...document.querySelectorAll('.toast__message')].map((t) => t.textContent)")).toEqual([])
    expect(onDisk()).toContain('"Second"')
    ok(dir, 'press', 'Escape')
  })
})
