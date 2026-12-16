/**
 * Escape closes the one-line dialog wherever its focus is, as it does every other dialog (PROGRESS.md decision 677,
 * the fourth audit's settings-keys 17). Only Escape in the field closed it: with Cancel or Create focused, the New
 * note dialog, which also names folders and renames notes and tags, stayed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const open = (): boolean => ok(dir, 'eval', 'Boolean(document.querySelector(".modal--prompt"))').value as boolean
const focused = (): string => ok(dir, 'eval', 'document.activeElement?.textContent?.trim() ?? ""').value as string

beforeAll(() => {
  writeVault(vault, { 'A.md': '# A\n', 'Docs/B.md': '# B\n', 'Archive/C.md': '# C\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', '"A.md"')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('Escape in the New note dialog (decision 677)', () => {
  it('closes it with a button focused', async () => {
    ok(dir, 'press', 'Mod+N')
    await until(open, Boolean)
    ok(dir, 'press', 'Tab')
    expect(['Cancel', 'Create']).toContain(focused())
    ok(dir, 'press', 'Escape')
    expect(await until(open, (shown) => !shown).catch(open)).toBe(false)
  })

  it('still closes it from the field', async () => {
    ok(dir, 'press', 'Mod+N')
    await until(open, Boolean)
    ok(dir, 'press', 'Escape')
    expect(await until(open, (shown) => !shown).catch(open)).toBe(false)
  })

  it('closes a suggestion list first, and the dialog with a second Escape', async () => {
    const listed = (): boolean =>
      ok(dir, 'eval', 'Boolean(document.querySelector(".modal--prompt .suggest"))').value as boolean
    ok(dir, 'click', 'label=More actions')
    ok(dir, 'click', 'text=Move to…')
    expect(await until(listed, Boolean).catch(listed)).toBe(true)
    ok(dir, 'press', 'Escape')
    expect(await until(listed, (shown) => !shown).catch(listed)).toBe(false)
    expect(open()).toBe(true)
    ok(dir, 'press', 'Escape')
    expect(await until(open, (shown) => !shown).catch(open)).toBe(false)
  })
})
