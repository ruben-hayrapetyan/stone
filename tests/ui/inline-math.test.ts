/**
 * Prices are prose and `$x^2$` is maths, in the editor as in print (PROGRESS.md decision 240). Any two dollars on a
 * line were drawn as an equation, so "Costs $5 and $10" showed the maths "5 and".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = '# Prices\n\nCosts $5 and $10; area $x^2$.\n\nEnd.\n'

beforeAll(() => {
  writeVault(vault, { 'Prices.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Prices.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('dollars on a line (decision 240)', () => {
  it('draw an equation only where they hug it', async () => {
    ok(dir, 'run', 'focus-note')
    // Off the line, where the equations are drawn.
    ok(dir, 'select', String(NOTE.length), String(NOTE.length))
    const drawn = await until(
      () => ok(dir, 'eval', `[...document.querySelectorAll('.note[data-focused="true"] .cm-content .cm-math')].length`).value as number,
      (count) => count > 0
    )
    expect(drawn).toBe(1)
    const line = ok(dir, 'eval', `[...document.querySelectorAll('.note[data-focused="true"] .cm-line')].map((e) => e.textContent).find((t) => t.includes('Costs'))`).value
    expect(line).toContain('$5 and $10')
  })
})
