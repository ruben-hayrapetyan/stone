/**
 * A canvas card for a web page opens it in the browser on a double-click, as a note's, a file's and another canvas's
 * cards open theirs (PROGRESS.md decision 322). Its address was a link that a click was kept from following, and
 * nothing else opened it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Links.canvas': "{\"nodes\": [{\"id\": \"web\", \"type\": \"link\", \"url\": \"https://example.com/guide\", \"x\": 0, \"y\": 0, \"width\": 300, \"height\": 120}], \"edges\": []}" })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Report {
  events: { toasts: unknown[]; external: unknown[] }
}

describe('a canvas card for a web page (decision 322)', () => {
  it('opens the page in the browser on a double-click', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => ok(dir, 'eval', `document.querySelector('[data-node-id="web"]') !== null`).value, Boolean, 15_000)
    const report = ok(dir, 'click', 'css=[data-node-id="web"]', '--double') as Report
    expect(report.events.toasts).toEqual([])
    expect(report.events.external).toEqual([{ kind: 'openExternal', target: 'https://example.com/guide' }])
  })
})
