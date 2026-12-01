/**
 * The second batch from the friction log in PROGRESS.md, driven against the
 * real app. The numbers match that batch's list.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const addNotes = (files: Record<string, string>): Promise<void> => addNotesTo(dir, vault, files)
const settingsOpen = (): boolean => ok(dir, 'state').settingsOpen

describe('1. Escape in Settings', () => {
  const suggestions = (): string[] =>
    ok(dir, 'eval', "[...document.querySelectorAll('.suggest [role=option]')].map((el) => el.textContent)").value

  it('closes Settings, and typing goes back into the note it was opened from', async () => {
    await addNotes({ 'Esc/Note.md': '# Note\n\nBody\n' })
    ok(dir, 'call', 'openNote', '"Esc/Note.md"')
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', 'Mod+End')
    ok(dir, 'press', 'Mod+,')
    expect(settingsOpen()).toBe(true)
    ok(dir, 'press', 'Escape')
    expect(settingsOpen()).toBe(false)
    ok(dir, 'type', '!')
    await until(() => ok(dir, 'doc', 'Esc/Note.md').content, (text: string) => text.endsWith('!') || text.endsWith('!\n'))
  })

  it('closes Settings when nothing inside it has focus', () => {
    ok(dir, 'press', 'Mod+,')
    ok(dir, 'click', 'css=.modal__title')
    ok(dir, 'eval', 'document.activeElement.blur()')
    ok(dir, 'press', 'Escape')
    expect(settingsOpen()).toBe(false)
  })

  it('closes an open suggestion list first, and Settings on the next Escape', async () => {
    ok(dir, 'press', 'Mod+,')
    ok(dir, 'click', 'label=Claude model')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'o')
    await until(() => suggestions(), (shown) => shown.length > 0)
    ok(dir, 'press', 'Escape')
    expect(suggestions()).toEqual([])
    expect(settingsOpen()).toBe(true)
    ok(dir, 'press', 'Escape')
    expect(settingsOpen()).toBe(false)
  })

  it('cancels recording a shortcut without closing Settings', () => {
    ok(dir, 'press', 'Mod+,')
    ok(dir, 'click', 'label=Add a shortcut for Go to a file')
    ok(dir, 'press', 'Escape')
    expect(ok(dir, 'eval', "document.body.textContent.includes('Press a chord')").value).toBe(false)
    expect(settingsOpen()).toBe(true)
    ok(dir, 'press', 'Escape')
    expect(settingsOpen()).toBe(false)
  })
})
