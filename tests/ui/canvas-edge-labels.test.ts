/**
 * A canvas arrow shows its label halfway along it (PROGRESS.md decision 318). The label was never drawn.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Flow.canvas': "{\"nodes\": [{\"id\": \"ask\", \"type\": \"text\", \"text\": \"Raining?\", \"x\": 0, \"y\": 0, \"width\": 160, \"height\": 60}, {\"id\": \"yes\", \"type\": \"text\", \"text\": \"Take an umbrella\", \"x\": 400, \"y\": 0, \"width\": 160, \"height\": 60}], \"edges\": [{\"id\": \"e1\", \"fromNode\": \"ask\", \"fromSide\": \"right\", \"toNode\": \"yes\", \"toSide\": \"left\", \"label\": \"yes\"}]}" })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a canvas arrow with a label (decision 318)', () => {
  it('shows the label between its cards', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => evalIn<number>("document.querySelectorAll('.cnode').length"), (count) => count === 2, 15_000)
    const label = evalIn<{ text: string; x: number } | null>(
      `(() => { const t = [...document.querySelectorAll('.canvasview__edges text')].find((el) => el.textContent === 'yes'); return t ? { text: t.textContent, x: Number(t.getAttribute('x')) } : null })()`
    )
    expect(label).toEqual({ text: 'yes', x: 280 })
  })
})
