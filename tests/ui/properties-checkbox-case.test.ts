/**
 * A checkbox written `True` shows ticked in the Properties panel (PROGRESS.md decision 584, the third audit's
 * canvas-views 25). Views read `done: True` as Yes, as the index does, and the panel left its box empty.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Gamma.md': '---\ndone: True\n---\n\n# Gamma\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const box = (): boolean | null =>
  ok(dir, 'eval', "document.querySelector('#prop-done')?.checked ?? null").value as boolean | null

describe('a checkbox written True, in the Properties panel (third audit, canvas-views 25)', () => {
  it('shows ticked', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Gamma.md'))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Gamma.md')
    ok(dir, 'run', 'properties')
    await until(box, (checked) => checked !== null, 10_000)
    expect(box()).toBe(true)
  })
})
