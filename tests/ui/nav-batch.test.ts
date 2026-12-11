/**
 * The navigation and note-safety batch, driven against the real app. The
 * numbers match the batch's list in PROGRESS.md.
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

interface Doc {
  relPath: string
  content: string
  dirty: boolean
  selection: { from: number; to: number; line: number } | null
}
interface Tab { relPath: string }
interface Pane { tabs: Tab[]; active: number }

const addNotes = (files: Record<string, string>): Promise<void> => addNotesTo(dir, vault, files)
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const doc = (): Doc => ok(dir, 'doc') as Doc
const press = (...chords: string[]): void => {
  for (const chord of chords) ok(dir, 'press', chord)
}
const onDisk = (rel: string): string | null => {
  const file = path.join(vault, rel)
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
}
const panes = (): Pane[] => ok(dir, 'state', 'panes').panes as Pane[]
const caretLine = (): number | undefined => doc().selection?.line
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function open(relPath: string, files: Record<string, string> = {}): Promise<void> {
  if (Object.keys(files).length) await addNotes(files)
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"keep":true}')
  await until(() => doc(), (d) => d.relPath === relPath && d.content !== null)
  await until(() => evalIn<boolean>("Boolean(document.querySelector('.cm-content .cm-line'))"), (shown) => shown)
}

/** Put the caret on the first line of the open note that has `text` in it, by clicking it. */
function caretTo(text: string): void {
  ok(dir, 'click', `css=.note[data-focused="true"] .cm-content >> has=${text}`)
}

const deletedMark = (): boolean => evalIn("Boolean(document.querySelector('.note__deleted'))")

describe('1. a note deleted outside Stone', () => {
  it('says so in the note and on its tab, and typing does not bring the file back', async () => {
    await open('Del/Gone.md', { 'Del/Gone.md': '# Gone\n\nBody.\n' })
    fs.unlinkSync(path.join(vault, 'Del/Gone.md'))
    await until(deletedMark, (shown) => shown, 8000)
    expect(evalIn<string>("document.querySelector('.note__deleted').innerText")).toContain('Deleted on disk')
    expect(evalIn<boolean>("Boolean(document.querySelector('.tab[aria-selected=\"true\"][data-deleted]'))")).toBe(true)

    ok(dir, 'click', 'css=.cm-content >> has=Body.')
    ok(dir, 'type', ' more')
    await sleep(2000)
    expect(onDisk('Del/Gone.md')).toBeNull()
  })

  it('writes it again, edits and all, with Save again', async () => {
    ok(dir, 'click', 'css=.note__deleted >> text=Save again')
    await until(() => onDisk('Del/Gone.md'), (text) => text !== null && text.includes('Body. more'))
    await until(deletedMark, (shown) => !shown)
  })

  it('writes it again with ⌘S', async () => {
    await open('Del/Save.md', { 'Del/Save.md': 'Keep me.\n' })
    fs.unlinkSync(path.join(vault, 'Del/Save.md'))
    await until(deletedMark, (shown) => shown, 8000)
    ok(dir, 'click', 'css=.cm-content >> has=Keep me.')
    press('Mod+s')
    await until(() => onDisk('Del/Save.md'), (text) => text === 'Keep me.\n')
    await until(deletedMark, (shown) => !shown)
  })

  it('closes the tab with Close', async () => {
    await open('Del/Close.md', { 'Del/Close.md': 'Close me.\n' })
    fs.unlinkSync(path.join(vault, 'Del/Close.md'))
    await until(deletedMark, (shown) => shown, 8000)
    ok(dir, 'click', 'css=.note__deleted >> text=Close')
    await until(() => panes().flatMap((p) => p.tabs.map((t) => t.relPath)), (open) => !open.includes('Del/Close.md'))
  })

  it('drops the mark when the file comes back, as a sync can bring it', async () => {
    await open('Del/Back.md', { 'Del/Back.md': 'Back soon.\n' })
    fs.unlinkSync(path.join(vault, 'Del/Back.md'))
    await until(deletedMark, (shown) => shown, 8000)
    fs.writeFileSync(path.join(vault, 'Del/Back.md'), 'Back soon.\n')
    await until(deletedMark, (shown) => !shown, 8000)
  })

  it('saves the typing it held once the file comes back as it was, as a branch switched back brings it', async () => {
    await open('Del/Held.md', { 'Del/Held.md': 'Held back.\n' })
    fs.unlinkSync(path.join(vault, 'Del/Held.md'))
    await until(deletedMark, (shown) => shown, 8000)
    caretTo('Held back.')
    press('End')
    ok(dir, 'type', ' typed')
    await sleep(1500)
    expect(onDisk('Del/Held.md')).toBeNull()
    fs.writeFileSync(path.join(vault, 'Del/Held.md'), 'Held back.\n')
    await until(() => onDisk('Del/Held.md'), (text) => text === 'Held back. typed\n', 8000)
    await until(() => doc().dirty, (dirty) => !dirty)
  })

  it('saves the typing over a file that came back changed, and keeps that change as a conflict copy', async () => {
    await open('Del/Changed.md', { 'Del/Changed.md': 'Mine.\n' })
    fs.unlinkSync(path.join(vault, 'Del/Changed.md'))
    await until(deletedMark, (shown) => shown, 8000)
    caretTo('Mine.')
    press('End')
    ok(dir, 'type', ' typed')
    await sleep(1500)
    fs.writeFileSync(path.join(vault, 'Del/Changed.md'), 'Theirs.\n')
    await until(() => onDisk('Del/Changed.md'), (text) => text === 'Mine. typed\n', 8000)
    const copies = await until(
      () => fs.readdirSync(path.join(vault, 'Del')).filter((name) => name.startsWith('Changed (conflict')),
      (names) => names.length === 1
    )
    expect(onDisk(`Del/${copies[0]}`)).toBe('Theirs.\n')
    // The conflict is told as an error, which stays until dismissed; later scenarios count errors of their own.
    const toasts = ok(dir, 'state', 'toasts').toasts as { message: string; tone: string }[]
    expect(toasts.filter((toast) => toast.tone === 'error').map((toast) => toast.message)).toEqual([
      expect.stringContaining(`kept as “${copies[0].replace(/\.md$/, '')}”`)
    ])
    ok(dir, 'call', 'dismissAllToasts')
  })

  it('is not set off by renaming or moving a note in Stone', async () => {
    await open('Del/Name.md', { 'Del/Name.md': 'Named.\n' })
    ok(dir, 'call', 'renameNote', '"Del/Name.md"', '"Renamed"')
    await until(() => doc().relPath, (p) => p === 'Del/Renamed.md')
    ok(dir, 'call', 'moveNote', '"Del/Renamed.md"', '"Elsewhere"')
    await until(() => doc().relPath, (p) => p === 'Elsewhere/Renamed.md')
    await sleep(1500)
    expect(deletedMark()).toBe(false)
  })
})

describe('2. renames and moves keep links by path working', () => {
  it('rewrites links by path, markdown links and relative links on a rename and a move', async () => {
    await addNotes({
      'Links/Site.md': '# Site\n\n[i](Index.md)\n',
      'Links/Index.md': '[[Links/Site]] [t](Site.md) [[Site#Part|label]]\n',
      'Top.md': '[[Links/Site]] [r](Links/Site.md#part) [[Links/Index]]\n'
    })
    ok(dir, 'call', 'renameNote', '"Links/Site.md"', '"Site 2"')
    await until(() => onDisk('Links/Index.md'), (t) => t === '[[Links/Site 2]] [t](Site%202.md) [[Site 2#Part|label]]\n')
    await until(() => onDisk('Top.md'), (t) => t === '[[Links/Site 2]] [r](Links/Site%202.md#part) [[Links/Index]]\n')

    ok(dir, 'call', 'moveNote', '"Links/Site 2.md"', '"Archive"')
    await until(() => onDisk('Links/Index.md'), (t) => t === '[[Archive/Site 2]] [t](../Archive/Site%202.md) [[Site 2#Part|label]]\n')
    await until(() => onDisk('Archive/Site 2.md'), (t) => t === '# Site\n\n[i](../Links/Index.md)\n')
  })

  it('renames a folder note with its folder, and the links to it', async () => {
    await addNotes({ 'Q3 Launch/Q3 Launch.md': '# Q3 Launch\n', 'Plans.md': 'See [[Q3 Launch]] and [[Q3 Launch/Q3 Launch#Goals]].\n' })
    ok(dir, 'call', 'renameFolder', '"Q3 Launch"', '"Q4 Launch"')
    await until(() => onDisk('Q4 Launch/Q4 Launch.md'), (t) => t !== null)
    await until(() => onDisk('Plans.md'), (t) => t === 'See [[Q4 Launch]] and [[Q4 Launch/Q4 Launch#Goals]].\n')
  })

  it('rewrites links into a folder that moved', async () => {
    ok(dir, 'call', 'moveFolder', '"Links"', '"Deep"')
    await until(() => onDisk('Top.md'), (t) => t !== null && t.includes('[[Deep/Links/Index]]'))
    await until(() => onDisk('Archive/Site 2.md'), (t) => t === '# Site\n\n[i](../Deep/Links/Index.md)\n')
  })
})

describe('3. renaming from the title', () => {
  const title = (): string => evalIn("document.querySelector('.note[data-focused=\"true\"] .note__title').value")

  it('cancels with Escape', async () => {
    await open('Title/Draft.md', { 'Title/Draft.md': 'Text of the draft.\n' })
    ok(dir, 'click', 'css=.note[data-focused="true"] .note__title')
    press('Mod+a')
    ok(dir, 'type', 'Changed')
    press('Escape')
    await sleep(800)
    expect(onDisk('Title/Draft.md')).not.toBeNull()
    expect(onDisk('Title/Changed.md')).toBeNull()
    expect(title()).toBe('Draft')
  })

  it('renames once with Enter, with no error, and puts the caret in the note', async () => {
    ok(dir, 'click', 'css=.note[data-focused="true"] .note__title')
    press('Mod+a')
    ok(dir, 'type', 'Final')
    const result = ok(dir, 'press', 'Enter')
    await until(() => onDisk('Title/Final.md'), (t) => t !== null)
    await sleep(800)
    const errors = (result.events?.toasts ?? []).concat(ok(dir, 'state', 'toasts').toasts).filter((t: { tone: string }) => t.tone === 'error')
    expect(errors).toEqual([])
    await until(() => evalIn<boolean>("Boolean(document.activeElement?.closest('.cm-editor'))"), (inEditor) => inEditor)
  })
})

describe('4 and 5. the command palette', () => {
  const rows = (): string[] => evalIn("[...document.querySelectorAll('.palette__row .palette__label')].map((r) => r.innerText.split('\\n')[0])")
  const sections = (): string[] => evalIn("[...document.querySelectorAll('.palette__group')].map((g) => g.innerText.toLowerCase())")

  it('opens with ⌘⇧P, and Export as PDF has no key of its own', async () => {
    await open('Welcome.md')
    press('Mod+Shift+p')
    await until(() => ok(dir, 'state', 'paletteOpen').paletteOpen, (o) => o === true)
    const { commands } = ok(dir, 'commands') as { commands: { id: string; keys: string[] }[] }
    expect(commands.find((c) => c.id === 'export-pdf')?.keys ?? []).toEqual([])
    press('Escape')
  })

  it('lists every command with nothing typed, Back and Save among them', async () => {
    press('Mod+k')
    await until(() => rows().length, (n) => n > 40)
    expect(rows()).toEqual(expect.arrayContaining(['Back', 'Forward', 'Save this note', 'Close this tab']))
  })

  it('finds a command by the starts of its words, and from words in any order', async () => {
    ok(dir, 'type', 'sidebar tog')
    await until(() => rows()[0], (first) => first === 'Toggle the sidebar')
    press('Mod+a', 'Backspace')
    ok(dir, 'type', 'colaf')
    await until(() => rows()[0], (first) => first === 'Collapse all folders in the file tree')
  })

  it('lists the command just run first next time', async () => {
    press('Enter')
    press('Mod+k')
    await until(() => sections()[0], (s) => s === 'recently used')
    expect(rows()[0]).toBe('Collapse all folders in the file tree')
    press('Escape')
  })
})

describe('6. quick open', () => {
  /** Each row's name, without the folder or line shown beside it. */
  const rows = (): string[] =>
    evalIn("[...document.querySelectorAll('.palette__row .palette__label')].map((r) => [...r.childNodes].filter((n) => !n.classList?.contains('palette__sub')).map((n) => n.textContent).join(''))")
  const quickOpen = async (keys = 'Mod+p'): Promise<void> => {
    press(keys)
    await until(() => evalIn<boolean>("Boolean(document.querySelector('[aria-label=\"Go to file\"] input'))"), (o) => o)
  }

  it('matches words in any order, across the folders', async () => {
    await addNotes({ 'Projects/beta/Plan.md': '# Plan\n', 'Projects/alpha/Plan.md': '# Plan\n' })
    await quickOpen()
    ok(dir, 'type', 'beta proj')
    await until(() => evalIn<string>("document.querySelector('.palette__row[data-active=\"true\"]')?.innerText ?? ''"), (row) => row.includes('Projects/beta'))
    press('Escape')
  })

  it('lists the notes opened last first, without the one in front', async () => {
    await open('Archive/Old.md')
    await open('Projects/Website.md')
    await open('Welcome.md')
    await quickOpen()
    await until(() => rows().slice(0, 2), (first) => first.join() === 'Website,Old')
    expect(rows()).not.toContain('Welcome')
    press('Escape')
  })

  it('goes to a heading with @', async () => {
    await open('Quick/Headings.md', { 'Quick/Headings.md': '# Top\n\ntext\n\n## Install\n\nmore\n\n## Setup\n\nend\n' })
    caretTo('text')
    await quickOpen()
    ok(dir, 'type', '@set')
    await until(() => rows()[0], (first) => first === 'Setup')
    press('Enter')
    await until(caretLine, (line) => line === 9)
    expect(doc().relPath).toBe('Quick/Headings.md')
  })

  it('goes to a line with :, and Ctrl+G opens it ready for one', async () => {
    await quickOpen()
    ok(dir, 'type', ':5')
    press('Enter')
    await until(caretLine, (line) => line === 5)
    await quickOpen('Ctrl+g')
    expect(evalIn<string>("document.querySelector('[aria-label=\"Go to file\"] input').value")).toBe(':')
    ok(dir, 'type', '11')
    press('Enter')
    await until(caretLine, (line) => line === 11)
  })
})

describe('7. Back and Forward follow jumps within a note', () => {
  const long = ['# Long', ...Array.from({ length: 40 }, (_, i) => `step ${i + 2}.`), '## Far', 'tail'].join('\n')

  it('goes back to the line before an outline jump, and forward again', async () => {
    await open('Nav/Long.md', { 'Nav/Long.md': long })
    caretTo('step 3.')
    ok(dir, 'call', 'setSidePanel', '"outline"')
    ok(dir, 'click', 'css=.outline >> text=Far')
    await until(caretLine, (line) => line === 42)
    ok(dir, 'run', 'back')
    await until(caretLine, (line) => line === 3)
    ok(dir, 'run', 'forward')
    await until(caretLine, (line) => line === 42)
  })

  it('goes back to the line the caret was on in the note before', async () => {
    caretTo('step 20.')
    await addNotes({ 'Nav/Other.md': 'Elsewhere.\n' })
    // As following a link does: the same tab moves to the other note.
    ok(dir, 'call', 'openNote', '"Nav/Other.md"', '{"inPlace":true}')
    await until(() => doc().relPath, (p) => p === 'Nav/Other.md')
    ok(dir, 'run', 'back')
    await until(() => doc().relPath, (p) => p === 'Nav/Long.md')
    await until(caretLine, (line) => line === 20)
  })
})

describe('8. ⌘-click on a link', () => {
  const link = 'css=.cm-content [data-wikilink="Welcome"]'

  it('opens it in a new tab, leaving this one where it was', async () => {
    await open('Click/From.md', { 'Click/From.md': 'Go to [[Welcome]] now.\n\nsecond line\n' })
    caretTo('second line')
    const before = panes()[0].tabs.length
    ok(dir, 'click', link, '--mods', 'Mod')
    await until(() => doc().relPath, (p) => p === 'Welcome.md')
    expect(panes()[0].tabs.length).toBe(before + 1)
    expect(panes()[0].tabs.map((t) => t.relPath)).toContain('Click/From.md')
  })

  it('opens it in a split beside with ⌘⌥-click', async () => {
    await open('Click/From.md')
    caretTo('second line')
    ok(dir, 'click', link, '--mods', 'Mod,Alt')
    await until(() => panes().length, (n) => n === 2)
    expect(doc().relPath).toBe('Welcome.md')
    ok(dir, 'call', 'closePane', '1')
  })
})

describe('9. backlinks show the line that links', () => {
  it('lists the linking line, and opens the note there', async () => {
    await addNotes({
      'Back/Target.md': '# Target\n',
      'Back/Source.md': '# Source\n\nintro\n\nWe talked about [[Target]] at length.\n'
    })
    await open('Back/Target.md')
    ok(dir, 'call', 'setSidePanel', '"backlinks"')
    await until(() => evalIn<string>("document.querySelector('.inspector__scroll')?.innerText ?? ''"), (text) => text.includes('We talked about [[Target]] at length.'))
    ok(dir, 'click', 'css=.inspector__scroll >> has=We talked about')
    await until(() => doc().relPath, (p) => p === 'Back/Source.md')
    await until(caretLine, (line) => line === 5)
  })
})
