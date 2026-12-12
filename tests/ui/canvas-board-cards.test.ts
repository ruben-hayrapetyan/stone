/**
 * A canvas card for another canvas opens that canvas in the canvas view on a double-click (PROGRESS.md decision 321).
 * It was handed to the system's app, as any file that is not a note is.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'A board.canvas': "{\"nodes\": [{\"id\": \"road\", \"type\": \"file\", \"file\": \"Plans/Roadmap.canvas\", \"x\": 0, \"y\": 0, \"width\": 260, \"height\": 120}], \"edges\": []}", 'Plans/Roadmap.canvas': "{\"nodes\": [{\"id\": \"ship\", \"type\": \"text\", \"text\": \"Ship it\", \"x\": 0, \"y\": 0, \"width\": 200, \"height\": 80}], \"edges\": []}" })
  // The newest canvas opens first, and the board holding the card is the one to open.
  const old = new Date('2020-01-01')
  fs.utimesSync(path.join(vault, 'Plans/Roadmap.canvas'), old, old)
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Report {
  events: { toasts: unknown[]; external: unknown[] }
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a canvas card for another canvas (decision 321)', () => {
  it('opens that canvas in the view on a double-click', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => evalIn<boolean>(`document.querySelector('[data-node-id="road"]') !== null`), Boolean, 15_000)
    expect(evalIn<string>(`document.querySelector('[data-node-id="road"]').innerText`)).toContain('Roadmap.canvas')

    const report = ok(dir, 'click', 'css=[data-node-id="road"]', '--double') as Report
    expect(report.events.external).toEqual([])
    expect(report.events.toasts).toEqual([])
    await until(() => evalIn<boolean>(`document.querySelector('[data-node-id="ship"]') !== null`), Boolean, 10_000)
    expect(evalIn<string>(`document.querySelector('.canvasview__head select').value`)).toBe('Plans/Roadmap.canvas')
  })
})
