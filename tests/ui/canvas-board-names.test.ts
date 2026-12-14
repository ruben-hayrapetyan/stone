/**
 * Two boards of one name are told apart in the canvas view's list (PROGRESS.md decision 583, the third audit's
 * canvas-views 18). `Work/Plan.canvas` and `Home/Plan.canvas` were both "Plan", with nothing to say which was which.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const EMPTY = JSON.stringify({ nodes: [], edges: [] })

beforeAll(() => {
  writeVault(vault, { 'Work/Plan.canvas': EMPTY, 'Home/Plan.canvas': EMPTY, 'Map.canvas': EMPTY })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const options = (): string[] =>
  ok(dir, 'eval', "[...document.querySelectorAll('.canvasview__head option')].map((o) => o.textContent)").value as string[]

describe('two boards of one name in the canvas view (third audit, canvas-views 18)', () => {
  it('each have their folder beside the name, and a board alone in its name has none', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(options, (names) => names.length === 3, 15_000)
    expect(options().sort()).toEqual(['Map', 'Plan — Home', 'Plan — Work'])
  })
})
