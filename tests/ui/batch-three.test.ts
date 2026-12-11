/**
 * The third batch: tabs, navigation and files, driven against the real app.
 * The numbers match the batch's list in PROGRESS.md.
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
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

const openTabs = async (paths: string[]): Promise<void> => {
  ok(dir, 'press', 'Escape')
  for (const p of paths) ok(dir, 'call', 'openNote', JSON.stringify(p), '{"newTab":true}')
  await until(() => evalIn<string[]>("[...document.querySelectorAll('[data-tab] .tab__label')].map((l) => l.textContent)"), (tabs) => paths.every((p) => tabs.includes(p.split('/').pop()!.replace('.md', ''))))
}
/** Close a tab with its own ×, which shows while the pointer is over the tab. */
const clickClose = async (label: string): Promise<void> => {
  await until(() => {
    ok(dir, 'hover', `css=[data-tab] >> text=${label}`)
    return evalIn<boolean>(`Boolean(document.querySelector('[aria-label="Close ${label}"]')?.checkVisibility({ opacityProperty: true }))`)
  }, (shown) => shown)
  ok(dir, 'click', `css=[aria-label="Close ${label}"]`)
}
const tabs = (): string[] => evalIn("[...document.querySelectorAll('[data-tab] .tab__label')].map((l) => l.textContent)")
const state = (): { activeRelPath: string; panes: { tabs: { id: string }[] }[] } => ok(dir, 'state')

/** Start from no tabs, closing every tab in every pane through the store. */
function closeAllTabs(): void {
  for (;;) {
    const pane = state().panes.findIndex((p) => p.tabs.length > 0)
    if (pane === -1) return
    ok(dir, 'call', 'closeTab', String(pane), JSON.stringify(state().panes[pane].tabs[0].id))
  }
}

describe('1. closing a tab beside the one being read', () => {
  it('keeps showing the note being read when a tab to its left is closed', async () => {
    await addNotes({ 'Close/A.md': 'alpha text\n', 'Close/B.md': 'beta text\n', 'Close/C.md': 'gamma text\n' })
    closeAllTabs()
    await openTabs(['Close/A.md', 'Close/B.md', 'Close/C.md'])
    ok(dir, 'click', 'css=[data-tab] >> text=B')
    await until(() => state().activeRelPath, (p) => p === 'Close/B.md')
    await clickClose('A')
    await until(() => tabs(), (t) => !t.includes('A'))
    expect(state().activeRelPath).toBe('Close/B.md')
    await until(() => evalIn<string>("document.querySelector('.cm-content').innerText"), (text) => text.includes('beta text'))
    expect(evalIn("document.querySelector('[data-tab][aria-selected=true] .tab__label').textContent")).toBe('B')
  })

  it('shows the tab to the right when the tab being read is closed', async () => {
    closeAllTabs()
    await openTabs(['Close/A.md', 'Close/B.md', 'Close/C.md'])
    ok(dir, 'click', 'css=[data-tab] >> text=B')
    await until(() => state().activeRelPath, (p) => p === 'Close/B.md')
    await clickClose('B')
    await until(() => state().activeRelPath, (p) => p === 'Close/C.md')
    await until(() => evalIn<string>("document.querySelector('.cm-content').innerText"), (text) => text.includes('gamma text'))
  })
})

describe('2. Close others and Close to the right', () => {
  const menuOn = (label: string): void => {
    ok(dir, 'click', `css=[data-tab] >> text=${label}`, '--right')
  }

  it('Close others shows the tab it was chosen on, and loads its note', async () => {
    closeAllTabs()
    await openTabs(['Close/A.md', 'Close/B.md', 'Close/C.md'])
    menuOn('B')
    ok(dir, 'click', 'text=Close others')
    await until(() => tabs(), (t) => t.length === 1)
    expect(tabs()).toEqual(['B'])
    expect(state().activeRelPath).toBe('Close/B.md')
    await until(() => evalIn<string>("document.querySelector('.cm-content').innerText"), (text) => text.includes('beta text'))
  })

  it('Close to the right shows the tab it was chosen on when the one being read was closed', async () => {
    closeAllTabs()
    await openTabs(['Close/A.md', 'Close/B.md', 'Close/C.md'])
    menuOn('A')
    ok(dir, 'click', 'text=Close to the right')
    await until(() => tabs(), (t) => t.length === 1)
    expect(state().activeRelPath).toBe('Close/A.md')
    await until(() => evalIn<string>("document.querySelector('.cm-content').innerText"), (text) => text.includes('alpha text'))
  })

  it('Close to the right keeps the note being read when it is not among those closed', async () => {
    closeAllTabs()
    await openTabs(['Close/A.md', 'Close/B.md', 'Close/C.md'])
    ok(dir, 'click', 'css=[data-tab] >> text=A')
    await until(() => state().activeRelPath, (p) => p === 'Close/A.md')
    menuOn('B')
    ok(dir, 'click', 'text=Close to the right')
    await until(() => tabs(), (t) => t.length === 2)
    expect(state().activeRelPath).toBe('Close/A.md')
  })
})

describe('3. where a note opens on the page', () => {
  const long = (name: string): string => `# ${name}\n\n${Array.from({ length: 200 }, (_, i) => `Line ${i} of ${name}.\n\n`).join('')}`
  const scrollTop = (): number => evalIn("Math.round(document.querySelector('.note__scroll').scrollTop)")
  const openAndScroll = async (relPath: string, top: number): Promise<void> => {
    ok(dir, 'call', 'openNote', JSON.stringify(relPath))
    await until(() => state().activeRelPath, (p) => p === relPath)
    await until(() => evalIn<number>("document.querySelector('.note__scroll').scrollHeight"), (h) => h > top + 1000)
    ok(dir, 'eval', `document.querySelector('.note__scroll').scrollTop = ${top}`)
    await until(() => scrollTop(), (t) => t === top)
  }

  it('opens a different note at its top, not where the last one was scrolled to', async () => {
    await addNotes({ 'Scroll/First.md': long('First'), 'Scroll/Second.md': long('Second') })
    closeAllTabs()
    await openAndScroll('Scroll/First.md', 2000)
    ok(dir, 'call', 'openNote', '"Scroll/Second.md"')
    await until(() => state().activeRelPath, (p) => p === 'Scroll/Second.md')
    await until(() => evalIn<string>("document.querySelector('.cm-content').innerText"), (text) => text.includes('of Second'))
    expect(scrollTop()).toBe(0)
  })

  it('goes back to a note where it was left', async () => {
    closeAllTabs()
    await openAndScroll('Scroll/First.md', 1500)
    ok(dir, 'call', 'openNote', '"Scroll/Second.md"')
    await until(() => state().activeRelPath, (p) => p === 'Scroll/Second.md')
    ok(dir, 'call', 'goBack')
    await until(() => state().activeRelPath, (p) => p === 'Scroll/First.md')
    await until(() => scrollTop(), (t) => Math.abs(t - 1500) < 30)
  })

  it('shows each tab where it was left when switching between them', async () => {
    closeAllTabs()
    ok(dir, 'call', 'openNote', '"Scroll/First.md"', '{"newTab":true}')
    await openAndScroll('Scroll/First.md', 1200)
    ok(dir, 'call', 'openNote', '"Scroll/Second.md"', '{"newTab":true}')
    await until(() => state().activeRelPath, (p) => p === 'Scroll/Second.md')
    await until(() => scrollTop(), (t) => t === 0)
    ok(dir, 'click', 'css=[data-tab] >> text=First')
    await until(() => state().activeRelPath, (p) => p === 'Scroll/First.md')
    await until(() => scrollTop(), (t) => Math.abs(t - 1200) < 30)
  })
})

describe('4. renaming and deleting from the keyboard', () => {
  const exists = (rel: string): boolean => fs.existsSync(path.join(vault, rel))
  /** Put keyboard focus on a tree row by its label, as arrowing to it would. */
  const focusRow = async (label: string): Promise<void> => {
    await until(
      () =>
        evalIn<boolean>(`(() => {
          const row = [...document.querySelectorAll('.sidebar__list [data-treerow]')].find((r) => r.querySelector('.treerow__label')?.textContent === ${JSON.stringify(label)})
          row?.focus()
          return document.activeElement === row
        })()`),
      (focused) => focused
    )
  }
  const box = (): { value: string; start: number; end: number; focused: boolean } | null =>
    evalIn("(() => { const i = document.querySelector('.sidebar__list .treerow__input'); return i && { value: i.value, start: i.selectionStart, end: i.selectionEnd, focused: document.activeElement === i } })()")
  const labels = (): string[] => evalIn("[...document.querySelectorAll('.sidebar__list .treerow__label')].map((l) => l.textContent)")

  it('renames a note in place with F2, its name selected to type over', async () => {
    await addNotes({ 'Keys/Draft.md': 'draft body\n', 'Keys/Second.md': 'second\n' })
    ok(dir, 'press', 'Escape')
    await until(() => labels(), (l) => l.includes('Keys'))
    if (!labels().includes('Draft')) ok(dir, 'click', 'css=.treerow--folder >> text=Keys')
    await focusRow('Draft')
    ok(dir, 'press', 'F2')
    expect(box()).toEqual({ value: 'Draft', start: 0, end: 5, focused: true })
    ok(dir, 'type', 'Final')
    ok(dir, 'press', 'Enter')
    await until(() => exists('Keys/Final.md'), (made) => made)
    expect(exists('Keys/Draft.md')).toBe(false)
    expect(fs.readFileSync(path.join(vault, 'Keys/Final.md'), 'utf8')).toBe('draft body\n')
    await until(() => labels(), (l) => l.includes('Final') && !l.includes('Draft'))
    expect(box()).toBeNull()
  })

  it('leaves the name as it was when Escape leaves the box', async () => {
    await focusRow('Final')
    ok(dir, 'press', 'F2')
    ok(dir, 'type', 'Something else')
    ok(dir, 'press', 'Escape')
    expect(box()).toBeNull()
    expect(labels()).toContain('Final')
    expect(exists('Keys/Final.md')).toBe(true)
  })

  it('says why a name is taken, and keeps the box until it is changed', async () => {
    await focusRow('Final')
    ok(dir, 'press', 'F2')
    ok(dir, 'type', 'Second')
    expect(evalIn("document.querySelector('.sidebar__list .treerow__error')?.textContent")).toBe('There’s already a note called “Second” here.')
    ok(dir, 'press', 'Enter')
    expect(box()?.value).toBe('Second')
    ok(dir, 'press', 'Escape')
    expect(exists('Keys/Final.md')).toBe(true)
  })

  it('renames a folder in place with F2', async () => {
    await addNotes({ 'Box/Inside.md': 'x\n' })
    await until(() => labels(), (l) => l.includes('Box'))
    await focusRow('Box')
    ok(dir, 'press', 'F2')
    expect(box()).toMatchObject({ value: 'Box', start: 0, end: 3, focused: true })
    ok(dir, 'type', 'Crate')
    ok(dir, 'press', 'Enter')
    await until(() => exists('Crate/Inside.md'), (moved) => moved)
    expect(exists('Box')).toBe(false)
  })

  it('moves a note to the trash with Delete, and offers Undo', async () => {
    await focusRow('Final')
    const result = ok(dir, 'press', 'Delete')
    await until(() => exists('Keys/Final.md'), (there) => !there)
    expect(result.events.toasts).toContainEqual(expect.objectContaining({ action: 'Undo' }))
  })

  it('moves a note to the trash with Mod+Backspace too', async () => {
    await focusRow('Second')
    ok(dir, 'press', 'Mod+Backspace')
    await until(() => exists('Keys/Second.md'), (there) => !there)
  })

  it('asks before a folder goes to the trash with Delete', async () => {
    await focusRow('Crate')
    const result = ok(dir, 'press', 'Delete')
    expect(result.events.dialogs[0]).toMatchObject({ kind: 'showMessageBox', answered: false })
    expect(exists('Crate/Inside.md')).toBe(true)
  })

  it('renames, duplicates and trashes the open note from the palette', async () => {
    await addNotes({ 'Keys/Palette.md': 'palette body\n' })
    ok(dir, 'call', 'openNote', '"Keys/Palette.md"')
    await until(() => state().activeRelPath, (p) => p === 'Keys/Palette.md')

    ok(dir, 'run', 'duplicate-note')
    await until(() => exists('Keys/Palette copy.md') || exists('Keys/Palette 2.md'), (made) => made)

    // Duplicating opens the copy, so the original is brought back to the front first.
    ok(dir, 'call', 'openNote', '"Keys/Palette.md"')
    await until(() => state().activeRelPath, (p) => p === 'Keys/Palette.md')
    ok(dir, 'run', 'rename-note')
    await until(() => box(), (b) => b !== null)
    expect(box()).toMatchObject({ value: 'Palette', focused: true })
    ok(dir, 'press', 'Escape')

    ok(dir, 'call', 'openNote', '"Keys/Palette.md"')
    const result = ok(dir, 'run', 'trash-note')
    await until(() => exists('Keys/Palette.md'), (there) => !there)
    expect(result.events.toasts).toContainEqual(expect.objectContaining({ action: 'Undo' }))
  })
})

describe('5. dragging notes and folders in the tree', () => {
  const exists = (rel: string): boolean => fs.existsSync(path.join(vault, rel))
  const row = (label: string): string => `css=.sidebar__list [data-treerow] >> text=${label}`
  const folderOpen = (label: string): boolean | null =>
    evalIn(`(() => {
      const r = [...document.querySelectorAll('.sidebar__list .treerow--folder')].find((f) => f.querySelector('.treerow__label')?.textContent === ${JSON.stringify(label)})
      return r ? r.getAttribute('aria-expanded') === 'true' : null
    })()`)
  /** A point in the tree below its last row, where a drop means the vault root. */
  const emptyTree = (): string =>
    evalIn(`(() => {
      const list = document.querySelector('.sidebar__list').getBoundingClientRect()
      const rows = [...document.querySelectorAll('.sidebar__list [data-treerow]')].map((r) => r.getBoundingClientRect().bottom)
      return Math.round(list.left + list.width / 2) + ',' + Math.round((Math.max(...rows) + list.bottom) / 2)
    })()`)
  const openFolder = async (label: string): Promise<void> => {
    await until(() => folderOpen(label), (open) => open !== null)
    if (!folderOpen(label)) ok(dir, 'click', `css=.sidebar__list .treerow--folder >> text=${label}`)
    await until(() => folderOpen(label), (open) => open === true)
  }

  it('moves a note to the vault root when it is dropped on the empty part of the tree', async () => {
    await addNotes({ 'Drag/Loose.md': 'loose\n', 'Drag/Target/Kept.md': 'kept\n', 'Drag/Moving/Inside.md': 'inside\n' })
    ok(dir, 'press', 'Escape')
    await openFolder('Drag')
    ok(dir, 'drag', row('Loose'), emptyTree())
    await until(() => exists('Loose.md'), (moved) => moved)
    expect(exists('Drag/Loose.md')).toBe(false)
  })

  it('moves a folder, with what is in it, into another folder', async () => {
    await openFolder('Drag')
    ok(dir, 'drag', row('Moving'), row('Target'))
    await until(() => exists('Drag/Target/Moving/Inside.md'), (moved) => moved)
    expect(exists('Drag/Moving')).toBe(false)
  })

  it('moves a folder to the vault root when it is dropped on the empty part of the tree', async () => {
    await openFolder('Target')
    // The move before this one is on disk before the tree has caught up, and for a moment shows the folder twice.
    await until(() => evalIn<number>("[...document.querySelectorAll('.sidebar__list [data-treerow] .treerow__label')].filter((l) => l.textContent === 'Moving').length"), (rows) => rows === 1)
    ok(dir, 'drag', row('Moving'), emptyTree())
    await until(() => exists('Moving/Inside.md'), (moved) => moved)
  })

  it('leaves a folder where it is when it is dropped into a folder of its own', async () => {
    await addNotes({ 'Outer/Inner/Deep.md': 'deep\n' })
    await openFolder('Outer')
    const result = ok(dir, 'drag', row('Outer'), row('Inner'))
    await new Promise((r) => setTimeout(r, 500))
    expect(exists('Outer/Inner/Deep.md')).toBe(true)
    expect(result.events.toasts.filter((t: { tone: string }) => t.tone === 'error')).toEqual([])
  })

  it('opens a closed folder that a dragged note is held over, and drops the note in it', async () => {
    await addNotes({ 'Shut/Already.md': 'already\n', 'Carry.md': 'carry\n' })
    await until(() => folderOpen('Shut'), (open) => open !== null)
    if (folderOpen('Shut')) ok(dir, 'click', 'css=.sidebar__list .treerow--folder >> text=Shut')
    await until(() => folderOpen('Shut'), (open) => open === false)
    ok(dir, 'drag', row('Carry'), row('Shut'), '--pause', '900')
    await until(() => exists('Shut/Carry.md'), (moved) => moved)
    expect(folderOpen('Shut')).toBe(true)
  })
})

describe('6. the tree follows the open note, and collapses', () => {
  const exists = (rel: string): boolean => fs.existsSync(path.join(vault, rel))
  const open = (): Record<string, boolean> =>
    evalIn(`Object.fromEntries([...document.querySelectorAll('.sidebar__list .treerow--folder')].map((r) => [r.dataset.path, r.getAttribute('aria-expanded') === 'true']))`)
  const noteRow = (relPath: string): { current: boolean; inView: boolean; focused: boolean } | null =>
    evalIn(`(() => {
      const row = document.querySelector('.sidebar__list [data-treerow][data-path=${JSON.stringify(JSON.stringify(relPath)).slice(1, -1)}]')
      if (!row) return null
      const list = document.querySelector('.sidebar__list').getBoundingClientRect()
      const box = row.getBoundingClientRect()
      return { current: row.getAttribute('aria-current') === 'true', inView: box.top >= list.top - 1 && box.bottom <= list.bottom + 1, focused: document.activeElement === row }
    })()`)

  it('closes every folder with Collapse all at the foot of the tree', async () => {
    await addNotes({ 'Reveal/Deep/Er/Note.md': 'deep note\n', 'Reveal/Other.md': 'x\n' })
    ok(dir, 'press', 'Escape')
    await until(() => open(), (folders) => 'Reveal' in folders)
    if (!open().Reveal) ok(dir, 'click', 'css=.sidebar__list .treerow--folder >> text=Reveal')
    await until(() => open(), (folders) => folders.Reveal === true && 'Reveal/Deep' in folders)
    ok(dir, 'click', 'css=[aria-label="Collapse all folders"]')
    await until(() => open(), (folders) => Object.values(folders).every((isOpen) => !isOpen))
  })

  /** Close folders by clicking their rows, deepest first, without Collapse all. */
  const closeByHand = async (paths: string[]): Promise<void> => {
    for (const folder of paths) {
      if (open()[folder]) ok(dir, 'click', `css=.sidebar__list .treerow--folder[data-path="${folder}"]`)
      await until(() => open()[folder], (isOpen) => isOpen !== true)
    }
  }

  it('opens the folders of a note opened from elsewhere, and shows its row', async () => {
    await addNotes({ 'Reveal/Deep/Er/Note.md': 'deep note\n', 'Elsewhere.md': 'elsewhere\n' })
    ok(dir, 'call', 'openNote', '"Elsewhere.md"')
    await until(() => open(), (folders) => 'Reveal/Deep/Er' in folders || folders.Reveal === false || folders['Reveal/Deep'] === false)
    await closeByHand(['Reveal/Deep/Er', 'Reveal/Deep', 'Reveal'])
    ok(dir, 'call', 'openNote', '"Reveal/Deep/Er/Note.md"')
    await until(() => noteRow('Reveal/Deep/Er/Note.md'), (row) => row !== null && row.current && row.inView)
    expect(open()).toMatchObject({ Reveal: true, 'Reveal/Deep': true, 'Reveal/Deep/Er': true })
  })

  it('puts focus on the open note’s row with Reveal in tree, from a filtered list', async () => {
    ok(dir, 'run', 'collapse-all')
    await until(() => open(), (folders) => Object.values(folders).every((isOpen) => !isOpen))
    ok(dir, 'type', 'zzz', '--into', 'css=.sidebar__filter')
    ok(dir, 'run', 'reveal-in-tree')
    await until(() => noteRow('Reveal/Deep/Er/Note.md'), (row) => row !== null && row.focused && row.inView)
  })

  it('shows a moved folder where it went', async () => {
    await addNotes({ 'Mover/Inside.md': 'x\n', 'Dest/Here.md': 'y\n' })
    ok(dir, 'run', 'collapse-all')
    await until(() => open(), (folders) => folders.Dest === false && folders.Mover === false)
    ok(dir, 'drag', 'css=.sidebar__list [data-treerow] >> text=Mover', 'css=.sidebar__list [data-treerow] >> text=Dest')
    await until(() => exists('Dest/Mover/Inside.md'), (moved) => moved)
    await until(() => open(), (folders) => folders.Dest === true && 'Dest/Mover' in folders)
  })

  it('brings in closed a folder that appears while Stone runs, and keeps a renamed folder as it was (decision 171)', async () => {
    await addNotes({ 'Arrived/Deep/Inside.md': 'x\n' })
    await until(() => open(), (folders) => 'Arrived' in folders)
    expect(open().Arrived).toBe(false)
    ok(dir, 'click', 'css=.sidebar__list .treerow--folder[data-path="Arrived"]')
    await until(() => open(), (folders) => folders.Arrived === true && 'Arrived/Deep' in folders)
    expect(open()['Arrived/Deep']).toBe(false)
    ok(dir, 'call', 'renameFolder', '"Arrived"', '"Landed"')
    await until(() => open(), (folders) => 'Landed' in folders && !('Arrived' in folders))
    await until(() => open(), (folders) => folders.Landed === true && folders['Landed/Deep'] === false)
  })
})

describe('7. typing goes into the note quick open opened', () => {
  /** The note whose editor has the keyboard, by its doc key, or null. */
  const typingInto = (): string | null =>
    evalIn(`document.activeElement?.closest('.cm-host')?.getAttribute('data-doc-key') ?? null`)
  const onDisk = (rel: string): string => fs.readFileSync(path.join(vault, rel), 'utf8')
  const quickOpen = async (query: string, label: string): Promise<void> => {
    ok(dir, 'press', 'Mod+P')
    await until(() => evalIn<boolean>("document.activeElement?.closest('.palette') !== null"), (inside) => inside)
    ok(dir, 'type', query)
    await until(
      () => evalIn<string[]>("[...document.querySelectorAll('.palette__row')].map((r) => r.textContent)"),
      (rows) => rows.length > 0 && rows[0].startsWith(label)
    )
  }
  const startIn = async (rel: string): Promise<void> => {
    ok(dir, 'press', 'Escape')
    closeAllTabs()
    ok(dir, 'call', 'openNote', JSON.stringify(rel))
    await until(() => state().activeRelPath, (p) => p === rel)
    ok(dir, 'click', 'css=.cm-content')
    await until(() => typingInto(), (key) => key === rel)
  }

  it('puts the keyboard in the note opened with Enter, so typing lands in it', async () => {
    await addNotes({ 'Quick/Start.md': 'start\n', 'Quick/Chosen one.md': 'chosen\n' })
    await startIn('Quick/Start.md')
    await quickOpen('chosen one', 'Chosen one')
    ok(dir, 'press', 'Enter')
    await until(() => typingInto(), (key) => key === 'Quick/Chosen one.md')
    ok(dir, 'type', 'typed here ')
    await until(() => onDisk('Quick/Chosen one.md'), (text) => text.includes('typed here'))
    expect(onDisk('Quick/Start.md')).toBe('start\n')
  })

  it('puts the keyboard in a note opened from the command palette too', async () => {
    await addNotes({ 'Quick/From palette.md': 'from palette\n' })
    await startIn('Quick/Start.md')
    ok(dir, 'press', 'Mod+K')
    await until(() => evalIn<boolean>("document.activeElement?.closest('.palette') !== null"), (inside) => inside)
    ok(dir, 'type', 'from palette')
    await until(
      () => evalIn<string[]>("[...document.querySelectorAll('.palette__row .palette__label')].map((r) => r.textContent)"),
      (rows) => rows.length > 0 && rows[0].startsWith('From palette')
    )
    ok(dir, 'press', 'Enter')
    await until(() => typingInto(), (key) => key === 'Quick/From palette.md')
  })

  it('opens the row the keyboard is on, not one that came to rest under a still pointer', async () => {
    await addNotes({ 'Quick/Start.md': 'start\n', 'Still/Pointer first.md': 'first\n', 'Still/Pointer second.md': 'second\n' })
    await startIn('Quick/Start.md')
    const labels = (): string[] => evalIn("[...document.querySelectorAll('.palette__row .palette__label')].map((r) => r.textContent)")
    const openPalette = async (): Promise<void> => {
      ok(dir, 'press', 'Mod+K')
      await until(() => evalIn<boolean>("document.activeElement?.closest('.palette') !== null"), (inside) => inside)
      ok(dir, 'type', 'pointer first')
      await until(() => labels(), (rows) => rows.length > 1 && rows[0].startsWith('Pointer first'))
    }
    await openPalette()
    const second = evalIn<string>(`(() => {
      const box = document.querySelectorAll('.palette__row')[1].getBoundingClientRect()
      return Math.round(box.left + box.width / 2) + ',' + Math.round(box.top + box.height / 2)
    })()`)
    ok(dir, 'press', 'Escape')
    ok(dir, 'hover', second)
    await openPalette()
    await new Promise((r) => setTimeout(r, 300))
    ok(dir, 'press', 'Enter')
    await until(() => state().activeRelPath, (p) => p !== 'Quick/Start.md')
    expect(state().activeRelPath).toBe('Still/Pointer first.md')
  })

  it('still moves the cursor to a row the pointer moves onto', async () => {
    await addNotes({ 'Quick/Start.md': 'start\n', 'Still/Pointer first.md': 'first\n', 'Still/Pointer second.md': 'second\n' })
    await startIn('Quick/Start.md')
    ok(dir, 'press', 'Mod+K')
    ok(dir, 'type', 'pointer first')
    await until(() => evalIn<number>("document.querySelectorAll('.palette__row').length"), (n) => n > 1)
    const [x, y] = evalIn<number[]>(`(() => {
      const box = document.querySelectorAll('.palette__row')[1].getBoundingClientRect()
      return [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)]
    })()`)
    for (const dx of [-20, -10, 0]) ok(dir, 'hover', `${x + dx},${y}`)
    await until(() => evalIn<number>("[...document.querySelectorAll('.palette__row')].findIndex((r) => r.dataset.active === 'true')"), (i) => i === 1)
    ok(dir, 'press', 'Escape')
  })

  it('puts the keyboard in the new tab opened with Mod+Enter', async () => {
    await addNotes({ 'Quick/In a tab.md': 'tab\n' })
    await startIn('Quick/Start.md')
    await quickOpen('in a tab', 'In a tab')
    ok(dir, 'press', 'Mod+Enter')
    await until(() => typingInto(), (key) => key === 'Quick/In a tab.md')
  })

  it('puts the keyboard in the split opened with Shift+Enter', async () => {
    await addNotes({ 'Quick/Beside.md': 'beside\n' })
    await startIn('Quick/Start.md')
    await quickOpen('beside', 'Beside')
    ok(dir, 'press', 'Shift+Enter')
    await until(() => evalIn<string | null>(`document.activeElement?.closest('[data-pane-index]')?.getAttribute('data-pane-index') ?? null`), (pane) => pane === '1')
    expect(typingInto()).toBe('Quick/Beside.md')
    ok(dir, 'call', 'closePane', '1')
  })
})

describe('8. more tabs than fit', () => {
  const strip = (): { left: number; room: number; width: number; fadeLeft: string | null; fadeRight: string | null } =>
    evalIn(`(() => {
      const s = document.querySelector('.tabstrip__tabs')
      return { left: s.scrollLeft, room: s.clientWidth, width: s.scrollWidth, fadeLeft: s.getAttribute('data-hidden-left'), fadeRight: s.getAttribute('data-hidden-right') }
    })()`)

  it('scrolls along the strip with the mouse wheel, fading only the ends that hide tabs', async () => {
    const names = Array.from({ length: 18 }, (_, i) => `Strip/Tab ${String(i + 1).padStart(2, '0')} with a long name.md`)
    await addNotes(Object.fromEntries(names.map((n) => [n, 'tab\n'])))
    closeAllTabs()
    await openTabs(names)
    await until(() => strip(), (s) => s.width > s.room + 200)
    evalIn("document.querySelector('.tabstrip__tabs').scrollLeft = 0")
    await until(() => strip(), (s) => s.left === 0 && s.fadeLeft === 'false' && s.fadeRight === 'true')

    ok(dir, 'scroll', 'css=.tabstrip__tabs', '300')
    await until(() => strip(), (s) => s.left > 0 && s.fadeLeft === 'true' && s.fadeRight === 'true')

    for (let i = 0; i < 30; i++) ok(dir, 'scroll', 'css=.tabstrip__tabs', '400')
    await until(() => strip(), (s) => s.left + s.room >= s.width - 1 && s.fadeLeft === 'true' && s.fadeRight === 'false')

    ok(dir, 'scroll', 'css=.tabstrip__tabs', '-300')
    await until(() => strip(), (s) => s.fadeRight === 'true')
  })

  it('fades neither end when every tab fits', async () => {
    closeAllTabs()
    await openTabs(['Strip/Tab 01 with a long name.md'])
    await until(() => strip(), (s) => s.fadeLeft === 'false' && s.fadeRight === 'false')
  })
})

describe('9. tabs and splits come back on relaunch', () => {
  const layout = (): { activePane: number; panes: { active: number; tabs: string[] }[] } => {
    const s = ok(dir, 'state') as { activePane: number; panes: { active: number; tabs: { relPath: string }[] }[] }
    return { activePane: s.activePane, panes: s.panes.map((p) => ({ active: p.active, tabs: p.tabs.map((t) => t.relPath) })) }
  }

  it('reopens the tabs and splits that were open, with the same note in front, leaving out a note since deleted', async () => {
    await addNotes({ 'Again/One.md': 'one text\n', 'Again/Two.md': 'two text\n', 'Again/Three.md': 'three text\n', 'Again/Gone.md': 'gone\n' })
    closeAllTabs()
    for (const note of ['Again/One.md', 'Again/Gone.md', 'Again/Two.md']) ok(dir, 'call', 'openNote', JSON.stringify(note), '{"newTab":true,"keep":true}')
    ok(dir, 'call', 'splitPane')
    ok(dir, 'call', 'openNote', '"Again/Three.md"', '{"pane":1,"keep":true}')
    await until(() => layout(), (l) => l.panes.length === 2 && l.panes[1].tabs.includes('Again/Three.md'))
    ok(dir, 'call', 'focusTab', '0', '2')
    await until(() => state().activeRelPath, (p) => p === 'Again/Two.md')
    const before = layout()

    ctl(dir, 'quit')
    fs.rmSync(path.join(vault, 'Again/Gone.md'))
    ok(dir, 'launch', '--vault', vault, '--no-build')

    await until(() => layout(), (l) => l.panes.length === 2)
    // A split starts with a copy of the tab it was made from, so the second pane held Two as well.
    expect(before).toEqual({
      activePane: 0,
      panes: [
        { active: 2, tabs: ['Again/One.md', 'Again/Gone.md', 'Again/Two.md'] },
        { active: 1, tabs: ['Again/Two.md', 'Again/Three.md'] }
      ]
    })
    expect(layout()).toEqual({
      activePane: 0,
      panes: [
        { active: 1, tabs: ['Again/One.md', 'Again/Two.md'] },
        { active: 1, tabs: ['Again/Two.md', 'Again/Three.md'] }
      ]
    })
    expect(state().activeRelPath).toBe('Again/Two.md')
    await until(() => evalIn<string>("document.querySelector('[data-pane-index=\"0\"] .cm-content')?.innerText ?? ''"), (text) => text.includes('two text'))
  })

  it('opens with nothing open when nothing was, as before', async () => {
    closeAllTabs()
    await until(() => layout(), (l) => l.panes.every((p) => p.tabs.length === 0))
    ctl(dir, 'quit')
    ok(dir, 'launch', '--vault', vault, '--no-build')
    await new Promise((r) => setTimeout(r, 800))
    expect(layout().panes.every((p) => p.tabs.length === 0)).toBe(true)
  })
})
