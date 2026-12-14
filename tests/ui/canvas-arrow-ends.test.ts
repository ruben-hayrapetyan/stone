/**
 * A canvas arrow has a head at each end its file asks for: none on a plain line, one at each end of a two-way arrow
 * (PROGRESS.md decision 319). Every arrow pointed at its end alone.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Links.canvas': "{\"nodes\": [{\"id\": \"a\", \"type\": \"text\", \"text\": \"Left\", \"x\": 0, \"y\": 0, \"width\": 160, \"height\": 60}, {\"id\": \"b\", \"type\": \"text\", \"text\": \"Right\", \"x\": 400, \"y\": 0, \"width\": 160, \"height\": 60}, {\"id\": \"c\", \"type\": \"text\", \"text\": \"Below\", \"x\": 400, \"y\": 200, \"width\": 160, \"height\": 60}], \"edges\": [{\"id\": \"line\", \"fromNode\": \"a\", \"toNode\": \"b\", \"toEnd\": \"none\"}, {\"id\": \"both\", \"fromNode\": \"a\", \"toNode\": \"c\", \"fromEnd\": \"arrow\"}]}" })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('the heads of a canvas arrow (decision 319)', () => {
  it('are none on a plain line and one at each end of a two-way arrow', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => evalIn<number>("document.querySelectorAll('.cnode').length"), (count) => count === 3, 15_000)
    const heads = evalIn<[string | null, string | null][]>(
      `[...document.querySelectorAll('.canvasview__edges > g > path.canvasview__edge')].map((p) => [p.getAttribute('marker-start'), p.getAttribute('marker-end')])`
    )
    expect(heads).toEqual([
      [null, null],
      ['url(#stone-arrow)', 'url(#stone-arrow)']
    ])
  })
})
