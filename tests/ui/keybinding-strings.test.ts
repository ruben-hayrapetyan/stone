/**
 * A key written as a string in settings.json, `"go-to-file": "Mod+Alt+E"` as VS Code's keybindings.json writes
 * one, binds that key (PROGRESS.md decision 270). Stone read each binding as a list, so the string threw while the
 * window was being drawn, and Stone opened to an empty window, with no way to reach the setting that caused it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Plan.md': '# Plan\n' })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ keybindings: { 'go-to-file': 'Mod+Alt+E', 'open-folder': 7 } }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a key binding written as a string (decision 270)', () => {
  it('leaves the window drawn', async () => {
    expect(await until(() => evalIn<boolean>("document.querySelector('.sidebar') !== null"), Boolean, 10_000)).toBe(true)
  })

  it('binds the key it names', async () => {
    ok(dir, 'press', 'Mod+Alt+E')
    expect(await until(() => evalIn<boolean>("document.querySelector('.palette') !== null"), Boolean)).toBe(true)
  })
})
