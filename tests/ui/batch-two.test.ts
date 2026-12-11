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
/** Leave no note focused, so a key must move the keyboard itself. Clicking the sidebar could land on a note. */
const takeFocusFromEditor = (): void => {
  ok(dir, 'eval', 'document.activeElement?.blur()')
}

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
    takeFocusFromEditor()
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
    takeFocusFromEditor()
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
    ok(dir, 'press', ctrlDigit(5))
    expect(state().activeRelPath).toBe('Num/Three.md')
  })

  it('goes to the last tab on 9, however many tabs there are, as VS Code does (decision 176)', async () => {
    ok(dir, 'press', ctrlDigit(1))
    expect(state().activeRelPath).toBe('Num/One.md')
    ok(dir, 'press', ctrlDigit(9))
    await until(() => state().activeRelPath, (relPath) => relPath === 'Num/Three.md')
  })

  it('leaves Mod+1 and Mod+2 switching views', () => {
    ok(dir, 'press', 'Mod+2')
    expect(state().view).toBe('views')
    ok(dir, 'press', 'Mod+1')
    expect(state().view).toBe('notes')
  })
})

describe('3. Ctrl+Tab in the order tabs were used', () => {
  const state = (): any => ok(dir, 'state')
  const ctrlTab = process.platform === 'darwin' ? 'Ctrl+Tab' : 'Mod+Tab'
  const ctrlShiftTab = process.platform === 'darwin' ? 'Ctrl+Shift+Tab' : 'Mod+Shift+Tab'
  const ctrlDigit = (n: number): string => (process.platform === 'darwin' ? `Ctrl+${n}` : `Alt+${n}`)
  /** The rows of the switcher, the highlighted one marked with a star. */
  const switcher = (): string[] =>
    ok(
      dir,
      'eval',
      "[...document.querySelectorAll('.tabswitch [role=option]')].map((el) => (el.getAttribute('aria-selected') === 'true' ? '*' : '') + el.querySelector('.tabswitch__name').textContent)"
    ).value

  /** One pane with One, Two and Three, used in the order Three, Two, One: One is current, Two came before it. */
  async function used(): Promise<void> {
    // A scenario that failed while holding Ctrl would leave it down for the next.
    ok(dir, 'release')
    ok(dir, 'press', 'Escape')
    await addNotes({ 'Mru/One.md': '# One\n', 'Mru/Two.md': '# Two\n', 'Mru/Three.md': '# Three\n' })
    while (state().panes.length > 1) ok(dir, 'call', 'closePane', '1')
    for (const t of state().panes[0].tabs) ok(dir, 'call', 'closeTab', '0', JSON.stringify(t.id))
    for (const p of ['Mru/One.md', 'Mru/Two.md', 'Mru/Three.md']) ok(dir, 'call', 'openNote', JSON.stringify(p), '{"newTab":true}')
    ok(dir, 'press', ctrlDigit(2))
    ok(dir, 'press', ctrlDigit(1))
    expect(state().activeRelPath).toBe('Mru/One.md')
  }

  it('flips to the tab used before with a quick Ctrl+Tab, and back with another', async () => {
    await used()
    ok(dir, 'press', ctrlTab)
    expect(state().activeRelPath).toBe('Mru/Two.md')
    expect(switcher()).toEqual([])
    ok(dir, 'press', ctrlTab)
    expect(state().activeRelPath).toBe('Mru/One.md')
  })

  it('lists the tabs most recent first while Ctrl is held, Tab moves down, and letting go opens the highlighted one', async () => {
    await used()
    ok(dir, 'press', ctrlTab, '--hold')
    expect(switcher()).toEqual(['One', '*Two', 'Three'])
    expect(state().activeRelPath).toBe('Mru/One.md')
    ok(dir, 'press', 'Tab')
    expect(switcher()).toEqual(['One', 'Two', '*Three'])
    ok(dir, 'press', 'Tab')
    expect(switcher()).toEqual(['*One', 'Two', 'Three'])
    ok(dir, 'press', 'Shift+Tab')
    expect(switcher()).toEqual(['One', 'Two', '*Three'])
    ok(dir, 'release')
    expect(switcher()).toEqual([])
    expect(state().activeRelPath).toBe('Mru/Three.md')
  })

  it('starts from the least recent with Ctrl+Shift+Tab, and moves with the arrow keys too', async () => {
    await used()
    ok(dir, 'press', ctrlShiftTab, '--hold')
    expect(switcher()).toEqual(['One', 'Two', '*Three'])
    ok(dir, 'press', 'ArrowUp')
    expect(switcher()).toEqual(['One', '*Two', 'Three'])
    ok(dir, 'press', 'ArrowDown')
    expect(switcher()).toEqual(['One', 'Two', '*Three'])
    ok(dir, 'release')
    expect(state().activeRelPath).toBe('Mru/Three.md')
  })

  it('puts the keyboard in the note it opens, so typing goes there', async () => {
    await used()
    takeFocusFromEditor()
    ok(dir, 'press', ctrlTab)
    ok(dir, 'type', 'mru')
    await until(() => ok(dir, 'doc', 'Mru/Two.md').content, (text: string) => text.includes('mru'))
  })

  it('stays on the current tab when Escape is pressed before letting go', async () => {
    await used()
    ok(dir, 'press', ctrlTab, '--hold')
    ok(dir, 'press', 'Tab')
    ok(dir, 'press', 'Escape')
    expect(switcher()).toEqual([])
    ok(dir, 'release')
    expect(state().activeRelPath).toBe('Mru/One.md')
  })

  it('opens a row that is clicked', async () => {
    await used()
    ok(dir, 'press', ctrlTab, '--hold')
    ok(dir, 'click', 'css=.tabswitch >> text=Three')
    ok(dir, 'release')
    expect(switcher()).toEqual([])
    expect(state().activeRelPath).toBe('Mru/Three.md')
  })

  it('keeps Mod+Alt+Arrow in strip order', async () => {
    await used()
    ok(dir, 'press', 'Mod+Alt+ArrowRight')
    expect(state().activeRelPath).toBe('Mru/Two.md')
    ok(dir, 'press', 'Mod+Alt+ArrowRight')
    expect(state().activeRelPath).toBe('Mru/Three.md')
  })
})

describe('4. the palette and quick open name notes by file', () => {
  /** Each row's text, name first, as shown. */
  const rows = (): string[] =>
    ok(dir, 'eval', "[...document.querySelectorAll('.palette .palette__row .palette__label')].map((el) => el.textContent)").value

  async function notesNamedApart(): Promise<void> {
    ok(dir, 'press', 'Escape')
    await addNotes({
      'Names4/Plain name.md': '# A different heading\n\nBody.\n',
      'Names4/2026-11-30.md': '# A long day\n'
    })
  }

  it('lists a note in the palette by its file name and folder, and opens it with Enter', async () => {
    await notesNamedApart()
    ok(dir, 'press', 'Mod+K')
    ok(dir, 'type', 'plain name')
    await until(() => rows(), (shown) => shown.length > 0 && shown[0].startsWith('Plain name'))
    expect(rows()[0]).toContain('Names4')
    expect(rows().some((row) => row.startsWith('A different heading'))).toBe(false)
    ok(dir, 'press', 'Enter')
    await until(() => ok(dir, 'state').activeRelPath, (active) => active === 'Names4/Plain name.md')
  })

  it('finds a daily note in the palette by the date the tree shows', async () => {
    ok(dir, 'press', 'Mod+K')
    ok(dir, 'type', '30 nov 2026')
    await until(() => rows(), (shown) => shown.length > 0 && shown[0].startsWith('30 Nov 2026'))
    ok(dir, 'press', 'Escape')
  })

  it('lists a note in quick open by its file name, with the letters typed marked', async () => {
    await notesNamedApart()
    ok(dir, 'press', 'Mod+P')
    ok(dir, 'type', 'plain')
    await until(() => rows(), (shown) => shown.length > 0 && shown[0].startsWith('Plain name'))
    expect(ok(dir, 'eval', "document.querySelector('.palette__row .palette__hit').textContent").value).toBe('Plain')
    expect(rows().some((row) => row.startsWith('A different heading'))).toBe(false)
    ok(dir, 'press', 'Escape')
  })

  it('finds a daily note in quick open by its date or by its file name', async () => {
    ok(dir, 'press', 'Mod+P')
    ok(dir, 'type', '30 nov')
    await until(() => rows(), (shown) => shown.length > 0 && shown[0].startsWith('30 Nov 2026'))
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', '2026-11-30')
    await until(() => rows(), (shown) => shown.length > 0 && shown[0].startsWith('30 Nov 2026'))
    ok(dir, 'press', 'Escape')
  })
})

describe('5. folder notes in the tree', () => {
  /** The rows of notes under a folder path, by the label shown. */
  const noteRows = (folder: string): string[] =>
    ok(dir, 'eval', `[...document.querySelectorAll('.sidebar__list .treerow[data-tip^="${folder}/"] .treerow__label')].map((el) => el.textContent)`).value
  const folderCount = (name: string): string | null =>
    ok(
      dir,
      'eval',
      `[...document.querySelectorAll('.treerow--folder')].find((row) => row.querySelector('.treerow__label')?.textContent === ${JSON.stringify(name)})?.querySelector('.treerow__count')?.textContent ?? null`
    ).value
  const current = (): string[] =>
    ok(dir, 'eval', "[...document.querySelectorAll('.sidebar__list [aria-current=true]')].map((el) => el.querySelector('.treerow__label').textContent)").value
  /** Open a folder that appeared while Stone ran, which comes in closed (decision 171). */
  const openFolder = async (folder: string): Promise<void> => {
    const expanded = (): string | null =>
      ok(dir, 'eval', `document.querySelector('.sidebar__list .treerow--folder[data-path="${folder}"]')?.getAttribute('aria-expanded') ?? null`).value
    await until(expanded, (state) => state !== null)
    if (expanded() === 'false') ok(dir, 'click', `css=.sidebar__list .treerow--folder[data-path="${folder}"]`)
  }

  it('lists a folder note inside its folder, and counts it', async () => {
    ok(dir, 'press', 'Escape')
    await addNotes({ 'Garden/Garden.md': '# About the garden\n', 'Garden/Roses.md': '# Roses\n' })
    await openFolder('Garden')
    await until(() => noteRows('Garden'), (rows) => rows.length === 2)
    expect(noteRows('Garden')).toEqual(['Garden', 'Roses'])
    expect(folderCount('Garden')).toBe('2')
  })

  it('lists a folder whose only note is its folder note', async () => {
    await addNotes({ 'Solo/Solo.md': '# Solo\n' })
    await openFolder('Solo')
    await until(() => noteRows('Solo'), (rows) => rows.length === 1)
    expect(folderCount('Solo')).toBe('1')
  })

  it('opens a folder note from its own row, which is then the one marked current', async () => {
    ok(dir, 'click', 'css=.treerow[data-tip^="Garden/Garden.md"]')
    await until(() => ok(dir, 'state').activeRelPath, (active) => active === 'Garden/Garden.md')
    expect(current()).toEqual(['Garden'])
    expect(ok(dir, 'eval', "document.querySelector('.treerow--folder[aria-current=true]')").value).toBeNull()
  })
})

describe('6. naming new notes and folders in the tree', () => {
  const exists = (rel: string): boolean => fs.existsSync(path.join(vault, rel))
  const naming = (): { folder: string | null; value: string; error: string | null; focused: boolean } | null =>
    ok(
      dir,
      'eval',
      `(() => {
        const row = document.querySelector('.treerow--naming')
        if (!row) return null
        const input = row.querySelector('input')
        return {
          folder: row.closest('[data-folder-path]')?.getAttribute('data-folder-path') ?? null,
          value: input.value,
          error: row.parentElement.querySelector('.treerow__error')?.textContent ?? null,
          focused: document.activeElement === input
        }
      })()`
    ).value

  /** The + on the Plants row, which shows while the row is hovered. */
  // A change on disk can take the hover away from a resting pointer (PROGRESS, stone-ctl), so hover until the + shows.
  const plantsPlus = async (): Promise<void> => {
    await until(
      () => {
        ok(dir, 'hover', 'css=.treerow--folder >> text=Plants')
        return ok(dir, 'eval', `Boolean(document.querySelector('[aria-label="New note in Plants"]')?.checkVisibility())`).value
      },
      (shown) => shown === true
    )
    ok(dir, 'click', 'label=New note in Plants')
  }

  async function garden(): Promise<void> {
    ok(dir, 'press', 'Escape')
    await addNotes({ 'Plants/Roses.md': '# Roses\n' })
    ok(dir, 'call', 'openNote', '"Plants/Roses.md"')
  }

  it('names a note in a box inside the folder from its +, without a dialog, and opens it ready to type', async () => {
    await garden()
    await plantsPlus()
    expect(ok(dir, 'state').textRequest).toBeNull()
    expect(naming()).toEqual({ folder: 'Plants', value: '', error: null, focused: true })
    ok(dir, 'type', 'Tulips')
    ok(dir, 'press', 'Enter')
    await until(() => ok(dir, 'state').activeRelPath, (active) => active === 'Plants/Tulips.md')
    expect(naming()).toBeNull()
    ok(dir, 'type', 'first words')
    await until(() => ok(dir, 'doc', 'Plants/Tulips.md').content, (text: string) => text.includes('first words'))
  })

  it('writes nothing when Escape leaves the box', async () => {
    await garden()
    await plantsPlus()
    ok(dir, 'type', 'Daisies')
    ok(dir, 'press', 'Escape')
    expect(naming()).toBeNull()
    expect(exists('Plants/Daisies.md')).toBe(false)
  })

  it('says under the box why a name is taken, keeps it, and creates once it is changed', async () => {
    await garden()
    await plantsPlus()
    ok(dir, 'type', 'roses')
    expect(naming()?.error).toBe('There’s already a note called “Roses” here.')
    ok(dir, 'press', 'Enter')
    expect(naming()).toMatchObject({ value: 'roses', error: 'There’s already a note called “Roses” here.', focused: true })
    ok(dir, 'type', ' 2')
    expect(naming()?.error).toBeNull()
    ok(dir, 'press', 'Enter')
    await until(() => exists('Plants/roses 2.md'), (made) => made)
  })

  it('creates a good name when focus leaves the box, and nothing for an empty one', async () => {
    await garden()
    await plantsPlus()
    ok(dir, 'eval', 'document.activeElement.blur()')
    expect(naming()).toBeNull()
    await plantsPlus()
    ok(dir, 'type', 'Lilies')
    ok(dir, 'eval', 'document.activeElement.blur()')
    await until(() => exists('Plants/Lilies.md'), (made) => made)
  })

  it('names a note from the folder’s menu the same way', async () => {
    await garden()
    ok(dir, 'click', 'css=.treerow--folder >> text=Plants', '--right')
    ok(dir, 'click', 'text=New note here')
    expect(naming()).toMatchObject({ folder: 'Plants', focused: true })
    ok(dir, 'press', 'Escape')
  })

  it('names a folder inside another from its menu, and shows it there', async () => {
    await garden()
    ok(dir, 'click', 'css=.treerow--folder >> text=Plants', '--right')
    ok(dir, 'click', 'text=New folder inside')
    expect(naming()).toMatchObject({ folder: 'Plants', focused: true })
    ok(dir, 'type', 'Bulbs')
    ok(dir, 'press', 'Enter')
    await until(() => exists('Plants/Bulbs'), (made) => made)
    await until(() => ok(dir, 'state').folders as string[], (folders) => folders.includes('Plants/Bulbs'))
    expect(exists('Plants/Bulbs/Bulbs.md')).toBe(false)
  })

  it('refuses a folder name already used there', async () => {
    await garden()
    ok(dir, 'click', 'css=.treerow--folder >> text=Plants', '--right')
    ok(dir, 'click', 'text=New folder inside')
    ok(dir, 'type', 'bulbs')
    expect(naming()?.error).toBe('There’s already a folder called “Bulbs” here.')
    ok(dir, 'press', 'Escape')
  })

  it('names a new note beside the open note from the sidebar’s New note, and a top folder from its button', async () => {
    await garden()
    ok(dir, 'click', 'css=.sidebar__new')
    expect(naming()).toMatchObject({ folder: 'Plants', focused: true })
    ok(dir, 'press', 'Escape')
    ok(dir, 'click', 'label=New folder')
    expect(naming()).toMatchObject({ folder: '', focused: true })
    ok(dir, 'type', 'Seeds')
    ok(dir, 'press', 'Enter')
    await until(() => exists('Seeds'), (made) => made)
  })

  it('gives focus back to the folder row when its menu closes with nothing chosen', async () => {
    await garden()
    ok(dir, 'click', 'css=.treerow--folder >> text=Plants', '--right')
    ok(dir, 'press', 'Escape')
    const focused = ok(dir, 'eval', "document.activeElement.closest('.treerow--folder')?.querySelector('.treerow__label')?.textContent ?? null").value
    expect(focused).toBe('Plants')
  })

  it('still asks in the dialog for Mod+N, which has no row in the tree', async () => {
    await garden()
    ok(dir, 'press', 'Mod+N')
    expect(ok(dir, 'state').textRequest).toMatchObject({ title: 'New note' })
    expect(naming()).toBeNull()
    ok(dir, 'press', 'Escape')
  })
})

describe('7. punctuation after a web address', () => {
  /** Each linked address, and the text marked as its link. */
  const links = (): string[] =>
    ok(
      dir,
      'eval',
      "[...document.querySelectorAll('.cm-content .tok-link')].map((el) => el.getAttribute('data-url') + ' | ' + el.textContent)"
    ).value

  it('is left out of the link, and a bracket that belongs to the address is kept', async () => {
    ok(dir, 'press', 'Escape')
    await addNotes({ 'Links7/Prose.md': '# Prose\n\nSee https://x.org/a. And (https://en.wikipedia.org/wiki/Foo_(bar)), then "https://y.org/b".\n' })
    ok(dir, 'call', 'openNote', '"Links7/Prose.md"')
    await until(() => links(), (found) => found.length === 3)
    expect(links()).toEqual([
      'https://x.org/a | https://x.org/a',
      'https://en.wikipedia.org/wiki/Foo_(bar) | https://en.wikipedia.org/wiki/Foo_(bar)',
      'https://y.org/b | https://y.org/b'
    ])
  })
})
