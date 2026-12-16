/**
 * A shortcut is listed once against a command: adding a key it already has changes nothing, and a key a settings file
 * holds twice shows one chip, which removes it (PROGRESS.md decision 679, the fourth audit's settings-keys 19). Adding
 * ⌘P to Go to a file, which had it, gave two "⌘P" chips, and clicking either removed both.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const ADD = 'label=Add a shortcut for Go to a file'

/** The chips against Go to a file in Settings, as written. */
const chips = (): string[] =>
  ok(dir, 'eval', `(() => {
    const add = document.querySelector('[aria-label="Add a shortcut for Go to a file"]')
    return [...(add?.closest('.row')?.querySelectorAll('.tagchip') ?? [])].map((chip) => chip.textContent.trim())
  })()`).value as string[]
const saved = (): string[] | undefined =>
  (ok(dir, 'state', 'settings').settings as { keybindings: Record<string, string[]> }).keybindings['go-to-file']

beforeAll(() => {
  writeVault(vault, { 'A.md': '# A\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('Go to a file’s shortcuts in Settings (decision 679)', () => {
  it('stay one ⌘P when ⌘P is added again', async () => {
    ok(dir, 'press', 'Mod+,')
    ok(dir, 'wait', ADD)
    const before = chips()
    expect(before).toHaveLength(1)
    ok(dir, 'click', ADD)
    ok(dir, 'press', 'Mod+P')
    ok(dir, 'press', 'Enter')
    await until(saved, (keys) => keys !== undefined).catch(saved)
    expect(saved()).toEqual(['Mod+P'])
    expect(chips()).toEqual(before)
  })

  it('show a key a settings file holds twice as one chip, which removes it', async () => {
    ok(dir, 'call', 'updateSettings', '{"keybindings":{"go-to-file":["Mod+P","Mod+P","F2"]}}')
    expect(await until(chips, (shown) => shown.length === 2).catch(chips)).toHaveLength(2)
    ok(dir, 'click', `css=.row:has([aria-label="Add a shortcut for Go to a file"]) .tagchip:first-child`)
    expect(await until(saved, (keys) => keys?.length === 1).catch(saved)).toEqual(['F2'])
  })
})
