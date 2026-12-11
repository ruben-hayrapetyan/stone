/**
 * The twelve "fix first" items from the friction log in PROGRESS.md, each
 * driven against the real app. The numbers match that list.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, ctlText, newSession, ok, until, writeVault, KEYS, onMacIt, IS_MAC } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const read = (file: string): string | null => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

const addNotes = (files: Record<string, string>): Promise<void> => addNotesTo(dir, vault, files)

describe('1. switching vaults', () => {
  it('saves an unsaved edit into its own vault, and writes nothing into the new one', async () => {
    const other = path.join(dir, 'second-vault')
    writeVault(other, { 'Other.md': '# Other\n' })
    ok(dir, 'click', 'css=.sidebar__list >> text=Welcome')
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', KEYS.docEnd)
    // Typed and switched at once: well inside the 900 ms autosave delay.
    ok(dir, 'type', '\\nUnsaved line XYZ', '--settle', '0')
    expect(ok(dir, 'doc').dirty).toBe(true)
    ok(dir, 'dialogs', '--answer', JSON.stringify(other))
    expect(ok(dir, 'run', 'open-folder').events.window).toBe('reloaded')

    expect(read(path.join(vault, 'Welcome.md'))).toContain('Unsaved line XYZ')
    expect(fs.existsSync(path.join(other, 'Welcome.md'))).toBe(false)
    expect(ok(dir, 'status').vault).toBe(fs.realpathSync(other))
    // Back to the first vault for the scenarios that follow.
    ok(dir, 'dialogs', '--answer', JSON.stringify(vault))
    ok(dir, 'run', 'open-folder')
    await until(() => ok(dir, 'status').vault, (v) => v === fs.realpathSync(vault))
  })
})

describe('2. moving notes and renaming folders', () => {
  it('keeps an open note on its new path when its folder is renamed, so edits reach the right file', async () => {
    ok(dir, 'call', 'openNote', '"Projects/Website.md"')
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', KEYS.docEnd)
    // Unsaved when the rename happens: the save still waiting must not re-create the old folder.
    ok(dir, 'type', '\\nBefore the rename.', '--settle', '0')
    ok(dir, 'click', 'css=.sidebar__list >> text=Projects', '--right')
    ok(dir, 'click', 'text=Rename folder')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'Work\\n')
    expect(ok(dir, 'state').activeRelPath).toBe('Work/Website.md')

    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', '\\nAfter the rename.')
    const content = await until(() => read(path.join(vault, 'Work/Website.md')) ?? '', (c) => c.includes('After the rename.'))
    expect(content).toContain('Before the rename.')
    expect(content).toContain('After the rename.')
    await new Promise((r) => setTimeout(r, 1500))
    expect(fs.existsSync(path.join(vault, 'Projects'))).toBe(false)
  })

  it('moves the tab of a note moved while open in the background', async () => {
    ok(dir, 'call', 'openNote', '"Archive/Old.md"', '{"newTab":true}')
    ok(dir, 'call', 'openNote', '"Welcome.md"', '{"newTab":true}')
    ok(dir, 'call', 'moveNote', '"Archive/Old.md"', '""')
    const tabs = ok(dir, 'state').panes.flatMap((p: { tabs: { relPath: string }[] }) => p.tabs.map((t) => t.relPath))
    expect(tabs).toContain('Old.md')
    expect(tabs).not.toContain('Archive/Old.md')
  })
})

describe('3. deleting a folder', () => {
  const archive = () => path.join(vault, 'Archive')
  const deleteArchive = (answer: number | null) => {
    if (answer !== null) ok(dir, 'dialogs', '--answer', String(answer))
    ok(dir, 'click', 'css=.sidebar__list >> text=Archive', '--right')
    return ok(dir, 'click', 'text=Move folder to trash')
  }

  it('asks first, and keeps the folder when the answer is Cancel', async () => {
    await addNotes({ 'Archive/Old.md': '# Old\n', 'Archive/Older.md': '# Older\n' })
    const result = deleteArchive(null)
    expect(result.events.dialogs[0]).toMatchObject({ kind: 'showMessageBox', answered: false })
    expect(result.events.dialogs[0].message).toMatch(/Archive/)
    expect(fs.existsSync(path.join(archive(), 'Old.md'))).toBe(true)
  })

  it('moves it to the trash when confirmed, and Undo brings it back whole', async () => {
    const result = deleteArchive(0)
    expect(fs.existsSync(archive())).toBe(false)
    expect(result.events.toasts).toContainEqual(expect.objectContaining({ action: 'Undo' }))
    ok(dir, 'click', 'css=.toasts >> text=Undo')
    await until(() => fs.existsSync(path.join(archive(), 'Older.md')), Boolean)
    expect(read(path.join(archive(), 'Old.md'))).toBe('# Old\n')
  })

  it('lists a trashed folder in Trash, and restores it from there', async () => {
    deleteArchive(0)
    ok(dir, 'run', 'view-trash')
    const trash = ok(dir, 'text', 'css=.tasks').text as string
    expect(trash).toMatch(/Archive/)
    expect(trash).toMatch(/folder · 2 notes/)
    ok(dir, 'click', 'css=.trashrow >> text=Restore')
    await until(() => fs.existsSync(path.join(archive(), 'Old.md')), Boolean)
    expect(fs.existsSync(path.join(archive(), 'Older.md'))).toBe(true)
  })

  it('offers Undo after deleting a single note too', async () => {
    await addNotes({ 'Scratch.md': '# Scratch\n' })
    const result = ok(dir, 'call', 'deleteNote', '"Scratch.md"')
    expect(result.events.toasts).toContainEqual(expect.objectContaining({ action: 'Undo' }))
    // Each delete keeps its own Undo, so the newest toast's is the one for this note.
    ok(dir, 'click', 'css=.toasts > .toast:last-child >> text=Undo')
    await until(() => fs.existsSync(path.join(vault, 'Scratch.md')), Boolean)
    expect(read(path.join(vault, 'Scratch.md'))).toBe('# Scratch\n')
  })
})

describe('4. a typo in settings.json', () => {
  /** A copy of Stone whose settings file was hand-edited before it launched. */
  function launchWithSettingsFile(text: string): { dir: string; file: string } {
    const session = newSession()
    const file = path.join(session.dir, 'user-data', 'settings.json')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
    ok(session.dir, 'launch', '--vault', session.vault)
    return { dir: session.dir, file }
  }

  it('keeps every setting around a stray comma, says where it is, and keeps them on the next change', () => {
    const { dir: session, file } = launchWithSettingsFile(
      '{\n  "vimMode": false,,\n  "editorFontSize": 20,\n  "keybindings": {"view-trash": ["Mod+Shift+T"]}\n}'
    )
    try {
      const state = ok(session, 'state')
      expect(ok(session, 'state', 'settings').settings).toMatchObject({ editorFontSize: 20, keybindings: { 'view-trash': ['Mod+Shift+T'] } })
      expect(state.toasts).toContainEqual(expect.objectContaining({ tone: 'error', message: expect.stringMatching(/settings\.json has an error at line 2/) }))
      ok(session, 'call', 'updateSettings', '{"vimMode": true}')
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
      expect(saved).toMatchObject({ vimMode: true, editorFontSize: 20, keybindings: { 'view-trash': ['Mod+Shift+T'] } })
    } finally {
      ctl(session, 'quit')
    }
  }, 120_000)

  it('leaves a file it cannot read untouched, and says why a change was not saved', () => {
    const broken = '{\n  "editorFontSize": 20,\n  "keybindings": {"view-trash": ["Mod+Shift+T"]}\n'
    const { dir: session, file } = launchWithSettingsFile(broken)
    try {
      expect(ok(session, 'state').toasts).toContainEqual(expect.objectContaining({ tone: 'error', message: expect.stringMatching(/won't change the file/) }))
      const result = ok(session, 'call', 'updateSettings', '{"vimMode": true}')
      expect(result.events.toasts).toContainEqual(expect.objectContaining({ tone: 'error', message: expect.stringMatching(/won't overwrite/) }))
      expect(fs.readFileSync(file, 'utf8')).toBe(broken)
    } finally {
      ctl(session, 'quit')
    }
  }, 120_000)
})

describe('5. Enter in the palette', () => {
  const search = (query: string) => {
    ok(dir, 'press', 'Escape')
    ok(dir, 'press', 'Mod+K')
    // Typed and entered at once, faster than the full-text search answers.
    ok(dir, 'type', query, '--settle', '0')
    return ok(dir, 'press', 'Enter')
  }

  it('runs the command that matches, instead of creating a note named after the query', async () => {
    await addNotes({ 'reference/Glossary.md': '# Glossary\n' })
    ok(dir, 'call', 'openNote', '"Welcome.md"')
    const panesBefore = ok(dir, 'state').panes.length
    search('split')
    await until(() => ok(dir, 'state').panes.length, (n) => n === panesBefore + 1)
    expect(fs.existsSync(path.join(vault, 'split.md'))).toBe(false)
    ok(dir, 'call', 'closePane', '1')
  })

  it('opens the note named as typed, instead of creating a duplicate', async () => {
    search('Glossary')
    await until(() => ok(dir, 'state').activeRelPath, (p) => p === 'reference/Glossary.md')
    expect(fs.existsSync(path.join(vault, 'Glossary.md'))).toBe(false)
  })

  it('still creates a note when nothing matches', async () => {
    search('Zebra quokka')
    // A new note lands beside the open one, so look anywhere in the vault.
    await until(() => fs.readdirSync(vault, { recursive: true }).some((f) => String(f).endsWith('Zebra quokka.md')), Boolean)
  })
})

describe('6. closing, reopening and switching tabs from the keyboard', () => {
  const tabs = (): string[] => ok(dir, 'state').panes[0].tabs.map((t: { relPath: string }) => t.relPath)
  const active = (): string | null => ok(dir, 'state').activeRelPath

  /** One pane holding exactly these notes, the last one active. */
  async function onlyTabs(paths: string[]): Promise<void> {
    // Its own notes, so what earlier scenarios renamed or deleted doesn't matter.
    await addNotes({ 'Tabs/One.md': '# One\n', 'Tabs/Two.md': '# Two\n', 'Tabs/Three.md': '# Three\n' })
    ok(dir, 'press', 'Escape')
    while (ok(dir, 'state').panes.length > 1) ok(dir, 'call', 'closePane', '1')
    for (const t of ok(dir, 'state').panes[0].tabs) ok(dir, 'call', 'closeTab', '0', JSON.stringify(t.id))
    for (const p of paths) ok(dir, 'call', 'openNote', JSON.stringify(p), '{"newTab":true}')
  }

  it('closes the active tab with Mod+W and leaves the window open', async () => {
    await onlyTabs(['Tabs/One.md', 'Tabs/Two.md', 'Tabs/Three.md'])
    const result = ok(dir, 'press', 'Mod+W')
    expect(result.events.window).toBeUndefined()
    expect(tabs()).toEqual(['Tabs/One.md', 'Tabs/Two.md'])
    expect(active()).toBe('Tabs/Two.md')
  })

  it('reopens closed tabs with Mod+Shift+T, newest first, each where it was', () => {
    ok(dir, 'press', 'Mod+W')
    expect(tabs()).toEqual(['Tabs/One.md'])
    ok(dir, 'press', 'Mod+Shift+T')
    expect(tabs()).toEqual(['Tabs/One.md', 'Tabs/Two.md'])
    expect(active()).toBe('Tabs/Two.md')
    ok(dir, 'press', 'Mod+Shift+T')
    expect(tabs()).toEqual(['Tabs/One.md', 'Tabs/Two.md', 'Tabs/Three.md'])
    expect(active()).toBe('Tabs/Three.md')
  })

  // Ctrl+Tab goes in the order tabs were used since; see tests/ui/batch-two.test.ts.
  it('steps through tabs with Mod+Alt+Arrow, wrapping, even from inside the editor', async () => {
    await onlyTabs(['Tabs/One.md', 'Tabs/Two.md', 'Tabs/Three.md'])
    ok(dir, 'click', 'css=.cm-content')
    const before = ok(dir, 'doc').content
    ok(dir, 'press', 'Mod+Alt+ArrowRight')
    expect(active()).toBe('Tabs/One.md')
    ok(dir, 'press', 'Mod+Alt+ArrowLeft')
    expect(active()).toBe('Tabs/Three.md')
    expect(ok(dir, 'doc', 'Tabs/Three.md').content).toBe(before)
    ok(dir, 'press', 'Mod+Alt+ArrowLeft')
    expect(active()).toBe('Tabs/Two.md')
    ok(dir, 'press', 'Mod+Alt+ArrowRight')
    expect(active()).toBe('Tabs/Three.md')
  })

  it('names Mod+W for Close this tab and Mod+Shift+W for Close Window in the menu', () => {
    const items: { path: string; accelerator?: string }[] = ok(dir, 'menu').items
    const chord = (path: string) => items.find((item) => item.path === path)?.accelerator
    expect(chord('File > Close this tab')).toBe('CommandOrControl+W')
    // Off the Mac the File menu has Exit instead: closing the last window there quits Stone.
    if (IS_MAC) expect(chord('File > Close Window')).toBe('CommandOrControl+Shift+W')
    expect(items.filter((item) => item.accelerator === 'CommandOrControl+W').map((item) => item.path)).toEqual(['File > Close this tab'])
  })

  onMacIt('closes the window with Mod+Shift+W, or with Mod+W once no tab is open', () => {
    for (const keys of ['Mod+Shift+W', 'Mod+W']) {
      const session = newSession()
      try {
        ok(session.dir, 'launch', '--vault', session.vault)
        if (keys === 'Mod+W') {
          for (const t of ok(session.dir, 'state').panes[0].tabs) ok(session.dir, 'call', 'closeTab', '0', JSON.stringify(t.id))
          expect(ok(session.dir, 'state').panes[0].tabs).toEqual([])
        } else ok(session.dir, 'call', 'openNote', '"Welcome.md"')
        expect(ok(session.dir, 'press', keys).events.window).toBe('closed')
      } finally {
        ctl(session.dir, 'quit')
      }
    }
  }, 120_000)
})

describe('7. naming a new note', () => {
  const notesNamed = (name: string): string[] =>
    (fs.readdirSync(vault, { recursive: true }) as string[]).map(String).filter((f) => path.basename(f) === `${name}.md`)

  it('asks for the name first, then puts the caret in the new note so typing goes into it', async () => {
    await addNotes({ 'Tabs/One.md': '# One\n' })
    ok(dir, 'press', 'Escape')
    ok(dir, 'call', 'openNote', '"Tabs/One.md"')
    ok(dir, 'press', 'Mod+N')
    expect(ok(dir, 'state').textRequest).toMatchObject({ title: 'New note' })
    expect(notesNamed('Untitled')).toEqual([])
    ok(dir, 'type', 'Groceries\\n')
    expect(ok(dir, 'state').activeRelPath).toBe('Tabs/Groceries.md')
    ok(dir, 'type', 'Milk')
    const saved = await until(() => read(path.join(vault, 'Tabs/Groceries.md')) ?? '', (c) => c.includes('Milk'))
    expect(saved.trim()).toBe('Milk')
  })

  it('writes nothing when the name is dismissed', () => {
    ok(dir, 'press', 'Mod+N')
    ok(dir, 'type', 'Abandoned')
    ok(dir, 'press', 'Escape')
    expect(ok(dir, 'state').textRequest).toBeNull()
    expect(notesNamed('Abandoned')).toEqual([])
    expect(notesNamed('Untitled')).toEqual([])
  })

  it('says why a name is taken, and keeps asking with the name still there', () => {
    ok(dir, 'press', 'Mod+N')
    ok(dir, 'type', 'groceries\\n')
    const request = ok(dir, 'state').textRequest
    expect(request).toMatchObject({ value: 'groceries' })
    expect(ok(dir, 'text', 'css=.modal--prompt').text).toMatch(/already a note called “Groceries”/)
    ok(dir, 'press', 'Escape')
    expect(notesNamed('Groceries')).toHaveLength(1)
  })

  it('names the note first from the sidebar’s New note (in the tree) and the tab strip’s + (in the dialog), where a space used to press the button again', () => {
    ok(dir, 'click', 'label=New note')
    ok(dir, 'type', 'Meeting notes\\n')
    expect(notesNamed('Meeting notes')).toHaveLength(1)
    ok(dir, 'click', 'css=.tabstrip__new')
    ok(dir, 'type', 'Second thoughts\\n')
    expect(notesNamed('Second thoughts')).toHaveLength(1)
    expect(notesNamed('Untitled')).toEqual([])
  })
})

describe('7. naming a new note, from a template', () => {
  it('asks for the name before writing, in the tree since the second batch, and puts the note beside the open one', async () => {
    await addNotes({ 'Templates/Meeting.md': '## Agenda\n', 'Tabs/One.md': '# One\n' })
    ok(dir, 'call', 'openNote', '"Tabs/One.md"')
    // With a template in the vault, New note offers it.
    ok(dir, 'click', 'css=.sidebar__new')
    ok(dir, 'click', 'css=[role=menuitem] >> text=Meeting')
    expect(ok(dir, 'state').textRequest).toBeNull()
    expect(ok(dir, 'eval', "document.querySelector('.treerow--naming')?.closest('[data-folder-path]')?.dataset.folderPath ?? null").value).toBe('Tabs')
    ok(dir, 'type', 'Standup\\n')
    const made = await until(() => read(path.join(vault, 'Tabs/Standup.md')), (c) => c !== null)
    expect(made).toContain('## Agenda')
    expect(ok(dir, 'state').activeRelPath).toBe('Tabs/Standup.md')
  })
})

describe('8. clicking a folder', () => {
  const expanded = (name: string): string | null =>
    ok(
      dir,
      'eval',
      `[...document.querySelectorAll('.treerow--folder')].find((row) => row.querySelector('.treerow__label')?.textContent === ${JSON.stringify(name)})?.getAttribute('aria-expanded') ?? null`
    ).value

  it('expands and collapses it, and writes nothing', async () => {
    await addNotes({ 'Shelf/Book.md': '# Book\n' })
    ok(dir, 'press', 'Escape')
    ok(dir, 'run', 'view-notes')
    const before = ok(dir, 'state').activeRelPath
    const first = expanded('Shelf')
    ok(dir, 'click', 'css=.treerow--folder >> text=Shelf')
    expect(expanded('Shelf')).toBe(first === 'true' ? 'false' : 'true')
    ok(dir, 'click', 'css=.treerow--folder >> text=Shelf')
    expect(expanded('Shelf')).toBe(first)
    expect(fs.existsSync(path.join(vault, 'Shelf/Shelf.md'))).toBe(false)
    expect(ok(dir, 'state').activeRelPath).toBe(before)
  })

  it('toggles with Enter from the keyboard too', () => {
    const first = expanded('Shelf')
    ok(dir, 'press', 'Enter')
    expect(expanded('Shelf')).toBe(first === 'true' ? 'false' : 'true')
    expect(fs.existsSync(path.join(vault, 'Shelf/Shelf.md'))).toBe(false)
  })

  it('makes only the folder with New folder', () => {
    ok(dir, 'click', 'label=New folder')
    ok(dir, 'type', 'Clients\\n')
    expect(fs.statSync(path.join(vault, 'Clients')).isDirectory()).toBe(true)
    expect(fs.readdirSync(path.join(vault, 'Clients'))).toEqual([])
  })

  it('still writes a folder note when asked for one from the folder’s menu', async () => {
    ok(dir, 'click', 'css=.treerow--folder >> text=Shelf', '--right')
    ok(dir, 'click', 'css=[role=menuitem] >> text=Add a folder note')
    await until(() => fs.existsSync(path.join(vault, 'Shelf/Shelf.md')), Boolean)
    expect(ok(dir, 'state').activeRelPath).toBe('Shelf/Shelf.md')
  })
})

describe('9. the tree shows filenames', () => {
  /** The labels of the notes in the Names folder, top to bottom. */
  const labels = (): string[] =>
    ok(dir, 'eval', "[...document.querySelectorAll('.sidebar__list .treerow[data-tip^=\"Names/\"] .treerow__label')].map((el) => el.textContent)").value

  it('labels a note by its filename, not its heading', async () => {
    await addNotes({ 'Names/Site.md': '# Website\n', 'Names/Middle.md': '# Aaa\n' })
    ok(dir, 'press', 'Escape')
    ok(dir, 'run', 'view-notes')
    // A folder that appears while Stone runs comes in closed (decision 171).
    const folder = 'css=.sidebar__list .treerow--folder[data-path="Names"]'
    const names = (): string | null =>
      ok(dir, 'eval', `document.querySelector('.sidebar__list .treerow--folder[data-path="Names"]')?.getAttribute('aria-expanded') ?? null`).value
    await until(names, (expanded) => expanded !== null)
    if (names() === 'false') ok(dir, 'click', folder)
    await until(labels, (shown) => shown.length === 2)
    expect(labels()).toEqual(['Middle', 'Site'])
  })

  it('moves a renamed note to its new name and place', async () => {
    ok(dir, 'call', 'renameNote', '"Names/Site.md"', '"Alpha"')
    await until(() => labels(), (shown) => shown.includes('Alpha'))
    expect(labels()).toEqual(['Alpha', 'Middle'])
  })

  it('names a duplicate after the file, not the heading', async () => {
    ok(dir, 'click', 'css=.sidebar__list .treerow >> text=Alpha', '--right')
    ok(dir, 'click', 'css=[role=menuitem] >> text=Duplicate')
    await until(() => fs.existsSync(path.join(vault, 'Names/Alpha copy.md')), Boolean)
    expect(fs.existsSync(path.join(vault, 'Names/Website copy.md'))).toBe(false)
    await until(() => labels(), (shown) => shown.includes('Alpha copy'))
    expect(labels()).toEqual(['Alpha', 'Alpha copy', 'Middle'])
  })

  it('numbers a copy of a copy, as VS Code does (decision 185)', async () => {
    ok(dir, 'click', 'css=.sidebar__list .treerow >> text=Alpha copy', '--right')
    ok(dir, 'click', 'css=[role=menuitem] >> text=Duplicate')
    await until(() => labels(), (shown) => shown.length === 4)
    ok(dir, 'click', 'css=.sidebar__list .treerow >> text=Alpha copy 2', '--right')
    ok(dir, 'click', 'css=[role=menuitem] >> text=Duplicate')
    await until(() => labels(), (shown) => shown.length === 5)
    expect(labels()).toEqual(['Alpha', 'Alpha copy', 'Alpha copy 2', 'Alpha copy 3', 'Middle'])
  })
})

describe('10. Replace all', () => {
  // More matches than the search shows lines for, which is where the counts went wrong.
  const LONG = Array.from({ length: 40 }, () => 'numbat numbat numbat numbat').join('\n')
  const read = (rel: string): string => fs.readFileSync(path.join(vault, rel), 'utf8')
  const shown = (selector: string): string => ok(dir, 'eval', `document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`).value
  const replaceAllWith = async (replacement: string, expected: string): Promise<void> => {
    ok(dir, 'click', 'css=.searchview__replace input')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', replacement)
    ok(dir, 'click', 'css=.searchview__replace >> text=Replace all')
    await until(() => shown('.searchview__warn'), (text) => text !== '')
    expect(shown('.searchview__warn')).toBe(expected)
    ok(dir, 'click', 'css=.searchview__replace >> text=Replace them')
  }

  it('counts every match, and confirms the number it then replaces', async () => {
    await addNotes({ 'Replace/Long.md': LONG, 'Replace/Short.md': 'one numbat here\n' })
    ok(dir, 'press', 'Escape')
    ok(dir, 'run', 'search')
    ok(dir, 'type', 'numbat', '--into', 'css=.searchview input')
    await until(() => shown('.searchview__meta'), (text) => text === '161 matches in 2 notes')
    ok(dir, 'click', 'css=.searchview__flags >> text=Replace')
    await replaceAllWith('wombat', 'Rewrites 161 matches in 2 notes.')
    await until(() => read('Replace/Short.md'), (text) => text === 'one wombat here\n')
    expect(read('Replace/Long.md').match(/wombat/g)).toHaveLength(160)
    await until(() => shown('.toasts > .toast:last-child'), (text) => text.includes('161 replacements across 2 notes.'))
    expect(shown('.toasts > .toast:last-child .toast__action')).toBe('Undo')
  })

  it('puts every note back with Undo', async () => {
    ok(dir, 'click', 'css=.toasts > .toast:last-child >> text=Undo')
    await until(() => read('Replace/Short.md'), (text) => text === 'one numbat here\n')
    expect(read('Replace/Long.md')).toBe(LONG)
  })

  it('leaves a note edited since the replace alone when undoing', async () => {
    await until(() => shown('.searchview__meta'), (text) => text === '161 matches in 2 notes')
    await replaceAllWith('emu', 'Rewrites 161 matches in 2 notes.')
    await until(() => read('Replace/Short.md'), (text) => text === 'one emu here\n')
    fs.writeFileSync(path.join(vault, 'Replace/Short.md'), 'one emu here, edited\n')
    ok(dir, 'click', 'css=.toasts > .toast:last-child >> text=Undo')
    await until(() => read('Replace/Long.md'), (text) => text === LONG)
    expect(read('Replace/Short.md')).toBe('one emu here, edited\n')
    await until(
      () => ok(dir, 'state').toasts,
      (toasts) => toasts.some((t: { message: string }) => t.message === 'Put back 1 note; left Replace/Short.md alone, edited since.')
    )
  })
})

describe('11. web addresses in a note', () => {
  const urls = (): string[] =>
    ok(dir, 'eval', "[...document.querySelectorAll('.cm-content .tok-link')].map((el) => el.getAttribute('data-url'))").value
  const tagsStyled = (): number => ok(dir, 'eval', "document.querySelectorAll('.cm-content .tok-tag').length").value
  const crashes = (): boolean => /Cannot read properties of undefined/.test(ctlText(dir, 'logs').stdout)

  it('are linked, and the rest of the note still renders', async () => {
    ok(dir, 'logs', '--clear')
    await addNotes({ 'Links/Web.md': '# Web\n\nSee https://example.org/a now, #tagged.\n\nPlain line\n' })
    ok(dir, 'call', 'openNote', '"Links/Web.md"')
    await until(() => urls(), (found) => found.length > 0)
    expect(urls()).toEqual(['https://example.org/a'])
    expect(tagsStyled()).toBe(1)
    expect(crashes()).toBe(false)
  })

  it('are linked as they are typed, without turning the preview off', async () => {
    ok(dir, 'click', 'has=Plain line')
    ok(dir, 'press', 'End')
    ok(dir, 'type', ' and https://example.net/b')
    await until(() => urls(), (found) => found.length === 2)
    expect(urls()).toEqual(['https://example.org/a', 'https://example.net/b'])
    expect(tagsStyled()).toBe(1)
    expect(crashes()).toBe(false)
  })
})

describe('12. fields with suggestions', () => {
  const suggestions = (): string[] =>
    ok(dir, 'eval', "[...document.querySelectorAll('.suggest [role=option]')].map((el) => el.textContent)").value

  it('suggest models as you type in Settings, and the window lives', async () => {
    ok(dir, 'press', 'Escape')
    ok(dir, 'press', 'Mod+,')
    ok(dir, 'click', 'label=Claude model')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'o')
    await until(() => suggestions(), (shown) => shown.length > 0)
    expect(suggestions()).toEqual(['opus', 'sonnet'])
    ok(dir, 'press', 'ArrowDown')
    ok(dir, 'press', 'ArrowDown')
    ok(dir, 'press', 'Enter')
    await until(() => ok(dir, 'state', 'settings').settings.claudeModel, (model) => model === 'sonnet')
    expect(suggestions()).toEqual([])
    ok(dir, 'press', 'Escape')
    expect(ok(dir, 'state').settingsOpen).toBe(false)
  })

  it('suggest the vault’s property names when adding one, and pick with a click', async () => {
    await addNotes({ 'Props/Known.md': '---\nstatus: draft\nsource: web\n---\n# Known\n', 'Props/Bare.md': '# Bare\n' })
    ok(dir, 'call', 'openNote', '"Props/Bare.md"')
    ok(dir, 'run', 'properties')
    ok(dir, 'click', 'text=Add a property')
    ok(dir, 'type', 's')
    await until(() => suggestions(), (shown) => shown.includes('status'))
    expect(suggestions()).toEqual(expect.arrayContaining(['status', 'source']))
    ok(dir, 'click', 'css=.suggest >> text=source')
    ok(dir, 'press', 'Enter')
    await until(() => fs.readFileSync(path.join(vault, 'Props/Bare.md'), 'utf8'), (text) => /^source:/m.test(text))
  })

  it('reload a window whose page crashed, and say so', async () => {
    ok(dir, 'crash')
    await until(
      () => {
        const reply = ctl(dir, 'state', 'toasts')
        return reply.code === 0 ? reply.json.toasts : []
      },
      (toasts: { message: string }[]) => toasts.some((t) => /^The window .+ and was reloaded\. /.test(t.message)),
      30_000
    )
  })
})
