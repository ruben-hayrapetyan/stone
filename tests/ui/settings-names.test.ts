/**
 * Every control in Settings has a name a screen reader says (PROGRESS.md decision 680, the fourth audit's
 * settings-keys 20). The "Vault theme" list was a combobox with no name, and the Claude agent's three switches, "Write
 * notes", "Search the web" and "Run commands", were checkboxes with none, their words beside them but not tied to them.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const CONTROL = /\] (combobox|textbox|checkbox|switch|slider|spinbutton|listbox|button|radio|searchbox)( \(|$)/

beforeAll(() => {
  writeVault(vault, { 'A.md': '# A\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('Settings’ controls (decision 680)', () => {
  it('all have a name', () => {
    ok(dir, 'press', 'Mod+,')
    ok(dir, 'wait', 'css=[role=dialog]')
    const lines = String(ok(dir, 'snapshot', '--root', 'css=[role=dialog]').text ?? '').split('\n')
    expect(lines.length).toBeGreaterThan(100)
    expect(lines.filter((line) => CONTROL.test(line))).toEqual([])
  })
})
