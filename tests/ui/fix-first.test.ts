/**
 * The twelve "fix first" items from the friction log in PROGRESS.md, each
 * driven against the real app. The numbers match that list.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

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

describe('1. switching vaults', () => {
  it('saves an unsaved edit into its own vault, and writes nothing into the new one', async () => {
    const other = path.join(dir, 'second-vault')
    writeVault(other, { 'Other.md': '# Other\n' })
    ok(dir, 'click', 'css=.sidebar__list >> text=Welcome')
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', 'Mod+ArrowDown')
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
    ok(dir, 'press', 'Mod+ArrowDown')
    // Unsaved when the rename happens: the save still waiting must not re-create the old folder.
    ok(dir, 'type', '\\nBefore the rename.', '--settle', '0')
    ok(dir, 'click', 'css=.sidebar__list >> text=Projects', '--right')
    ok(dir, 'click', 'text=Rename folder')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'Work\\n')
    expect(ok(dir, 'state').activeRelPath).toBe('Work/Website.md')

    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', 'Mod+ArrowDown')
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

  it('asks first, and keeps the folder when the answer is Cancel', () => {
    writeVault(vault, { 'Archive/Old.md': '# Old\n', 'Archive/Older.md': '# Older\n' })
    ok(dir, 'call', 'refreshVault')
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
    writeVault(vault, { 'Scratch.md': '# Scratch\n' })
    ok(dir, 'call', 'refreshVault')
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
    writeVault(vault, { 'reference/Glossary.md': '# Glossary\n' })
    ok(dir, 'call', 'refreshVault')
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
