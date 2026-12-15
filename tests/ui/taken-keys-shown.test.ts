/**
 * A key given to another command is shown against that command only: the palette, the start page and the tips of
 * "Open another file in this pane" showed ⌘P against Go to a file after ⌘P was bound to "Open the trash", as the
 * native menu stopped doing in decision 167 (PROGRESS.md decision 675, the fourth audit's settings-keys 15).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const evalIn = <T>(script: string): T => ok(dir, 'eval', script).value as T

/** The keys the palette shows against each of these commands. */
const paletteKeys = (): Record<string, string> =>
  evalIn(`Object.fromEntries([...document.querySelectorAll('.palette__row')].map((row) => [
    row.querySelector('.palette__label')?.textContent ?? '', row.querySelector('.palette__kbd')?.textContent ?? ''
  ]))`)
/** The hints along the start page's foot, each with its key. */
const startHints = (): string[] =>
  evalIn(`[...document.querySelectorAll('.start__hints > span')].map((hint) => hint.textContent.trim())`)
const crumbTip = (): string => evalIn(`document.querySelector('.note__crumb-file')?.dataset.tip ?? ''`)

beforeAll(() => {
  writeVault(vault, { 'A.md': '# A\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('keys shown with ⌘P bound to "Open the trash" (decision 675)', () => {
  it('shows ⌘P against Go to a file while it still runs it', async () => {
    ok(dir, 'call', 'openNote', '"A.md"')
    await until(crumbTip, (tip) => tip !== '')
    expect(crumbTip()).toMatch(/\((⌘P|Ctrl\+P)\)$/)
  })

  it('shows it against Open the trash, and not Go to a file, in the palette', async () => {
    ok(dir, 'call', 'updateSettings', '{"keybindings":{"view-trash":["Mod+P"]}}')
    ok(dir, 'press', 'Mod+Shift+P')
    ok(dir, 'type', 'trash')
    await until(paletteKeys, (keys) => 'Open the trash' in keys || Object.keys(keys).length > 0)
    expect(paletteKeys()['Open the trash']).toMatch(/⌘P|Ctrl\+P/)
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'go to a file')
    await until(paletteKeys, (keys) => 'Go to a file' in keys)
    expect(paletteKeys()['Go to a file']).toBe('')
    ok(dir, 'press', 'Escape')
  })

  it('names no key in the breadcrumb’s tip', () => {
    expect(crumbTip()).toBe('Open another file in this pane')
  })

  it('leaves Go to a file out of the start page’s hints, as it has no key to learn', async () => {
    ok(dir, 'run', 'close-all-tabs')
    const hints = await until(startHints, (shown) => shown.length > 0).catch(startHints)
    expect(hints.some((hint) => hint.startsWith('Terminal'))).toBe(true)
    expect(hints.filter((hint) => hint.startsWith('Go to a file'))).toEqual([])
  })
})
