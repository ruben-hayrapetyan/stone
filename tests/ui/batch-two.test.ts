/**
 * The second batch from the friction log in PROGRESS.md, driven against the
 * real app. The numbers match that batch's list.
 */
import fs from 'node:fs'
import path from 'node:path'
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

describe('found with item 3: a note opened again after its pane’s editor closed', () => {
  it('saves typing into that note, not into the note the old editor showed last', async () => {
    await addNotes({ 'Reopen/A.md': '# A\n', 'Reopen/B.md': '# B\n' })
    const tabs = (): { id: string }[] => ok(dir, 'state').panes[0].tabs
    while (ok(dir, 'state').panes.length > 1) ok(dir, 'call', 'closePane', '1')
    for (const t of tabs()) ok(dir, 'call', 'closeTab', '0', JSON.stringify(t.id))
    // A, then B: the editor remembers A as it leaves it, and shows B last.
    ok(dir, 'call', 'openNote', '"Reopen/A.md"', '{"newTab":true}')
    ok(dir, 'call', 'openNote', '"Reopen/B.md"', '{"newTab":true}')
    for (const t of tabs()) ok(dir, 'call', 'closeTab', '0', JSON.stringify(t.id))
    ok(dir, 'call', 'openNote', '"Reopen/A.md"', '{"newTab":true}')
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', 'Mod+End')
    ok(dir, 'type', 'typed into A')
    await until(() => fs.readFileSync(path.join(vault, 'Reopen/A.md'), 'utf8'), (text) => text.includes('typed into A'))
    expect(fs.readFileSync(path.join(vault, 'Reopen/B.md'), 'utf8')).toBe('# B\n')
  })
})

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

describe('2. focusing a split and picking a tab by number', () => {
  const state = (): any => ok(dir, 'state')
  const ctrlDigit = (n: number): string => (process.platform === 'darwin' ? `Ctrl+${n}` : `Alt+${n}`)

  /** One pane per list of notes, each pane's last note active, the first pane focused. */
  async function onlyPanes(...lists: string[][]): Promise<void> {
    while (state().panes.length > 1) ok(dir, 'call', 'closePane', '1')
    for (const t of state().panes[0].tabs) ok(dir, 'call', 'closeTab', '0', JSON.stringify(t.id))
    lists.forEach((paths, pane) => {
      if (pane > 0) ok(dir, 'call', 'splitPane')
      for (const p of paths) ok(dir, 'call', 'openNote', JSON.stringify(p), JSON.stringify({ pane, newTab: true }))
      if (pane > 0) ok(dir, 'call', 'closeTab', String(pane), JSON.stringify(state().panes[pane].tabs[0].id))
    })
    ok(dir, 'call', 'focusPane', '0')
  }

  const typedInto = (relPath: string, text: string): Promise<string> =>
    until(() => ok(dir, 'doc', relPath).content, (content: string) => content.includes(text))

  it('moves to the second split with Mod+Alt+2 and back with Mod+Alt+1, and typing follows', async () => {
    await addNotes({ 'Split/Left.md': '# Left\n', 'Split/Right.md': '# Right\n' })
    ok(dir, 'press', 'Escape')
    await onlyPanes(['Split/Left.md'], ['Split/Right.md'])
    expect(state().panes.map((p: any) => p.tabs.map((t: any) => t.relPath))).toEqual([['Split/Left.md'], ['Split/Right.md']])
    ok(dir, 'click', 'css=.sidebar')
    ok(dir, 'press', 'Mod+Alt+2')
    expect(state().activePane).toBe(1)
    ok(dir, 'type', 'rrr')
    await typedInto('Split/Right.md', 'rrr')
    ok(dir, 'press', 'Mod+Alt+1')
    expect(state().activePane).toBe(0)
    ok(dir, 'type', 'lll')
    await typedInto('Split/Left.md', 'lll')
    expect(ok(dir, 'doc', 'Split/Right.md').content).not.toContain('lll')
  })

  it('does nothing for a split that is not there', () => {
    ok(dir, 'press', 'Mod+Alt+3')
    expect(state().activePane).toBe(0)
    expect(state().panes.length).toBe(2)
  })

  it('picks a tab of the focused split by its number, and typing goes into it', async () => {
    await addNotes({ 'Num/One.md': '# One\n', 'Num/Two.md': '# Two\n', 'Num/Three.md': '# Three\n' })
    await onlyPanes(['Num/One.md', 'Num/Two.md', 'Num/Three.md'])
    ok(dir, 'click', 'css=.sidebar')
    ok(dir, 'press', ctrlDigit(2))
    expect(state().activeRelPath).toBe('Num/Two.md')
    ok(dir, 'type', 'two')
    await typedInto('Num/Two.md', 'two')
    ok(dir, 'press', ctrlDigit(1))
    expect(state().activeRelPath).toBe('Num/One.md')
    ok(dir, 'press', ctrlDigit(3))
    expect(state().activeRelPath).toBe('Num/Three.md')
  })

  it('does nothing for a number past the last tab', () => {
    ok(dir, 'press', ctrlDigit(9))
    expect(state().activeRelPath).toBe('Num/Three.md')
  })

  it('leaves Mod+1 and Mod+2 switching views', () => {
    ok(dir, 'press', 'Mod+2')
    expect(state().view).toBe('views')
    ok(dir, 'press', 'Mod+1')
    expect(state().view).toBe('notes')
  })
})
