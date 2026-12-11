/**
 * Selecting several rows of the file tree (PROGRESS.md decision 121), as in
 * VS Code's explorer: Cmd- or Ctrl-click adds a row, Shift-click selects a
 * range, and moving or trashing then acts on all of them. Before, each note
 * had to be moved or deleted on its own.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes, ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Alpha.md': '# Alpha\n',
    'Beta.md': '# Beta\n',
    'Gamma.md': '# Gamma\n',
    'Delta.md': '# Delta\n',
    'Box/Inside.md': '# Inside\n',
    'Shelf/Kept.md': '# Kept\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const exists = (rel: string): boolean => fs.existsSync(path.join(vault, rel))
const row = (relPath: string): string => `css=.sidebar__list [data-treerow][data-path="${relPath}"]`
const selected = (): string[] =>
  evalIn("[...document.querySelectorAll('.sidebar__list [data-treerow][aria-selected=\"true\"]')].map((r) => r.dataset.path).sort()")
const active = (): string | null => ok(dir, 'state', 'activeRelPath').activeRelPath as string | null
const promptText = (): string => evalIn("document.querySelector('.modal--prompt')?.innerText ?? ''")

describe('selecting in the tree', () => {
  it('selects the row clicked, and opens it', async () => {
    await until(() => evalIn<boolean>(`document.querySelector('.sidebar__list [data-path="Alpha.md"]') !== null`), (shown) => shown)
    ok(dir, 'click', row('Alpha.md'))
    await until(selected, (rows) => rows.join() === 'Alpha.md')
    await until(active, (open) => open === 'Alpha.md')
  })

  it('adds a row with Mod-click without opening it, and takes it away with another', async () => {
    ok(dir, 'click', row('Gamma.md'), '--mods', 'Mod')
    await until(selected, (rows) => rows.join() === 'Alpha.md,Gamma.md')
    expect(active()).toBe('Alpha.md')
    ok(dir, 'click', row('Gamma.md'), '--mods', 'Mod')
    await until(selected, (rows) => rows.join() === 'Alpha.md')
  })

  it('selects every row from the last one clicked to a Shift-clicked one', async () => {
    ok(dir, 'click', row('Alpha.md'))
    ok(dir, 'click', row('Delta.md'), '--mods', 'Shift')
    await until(selected, (rows) => rows.join() === 'Alpha.md,Beta.md,Delta.md')
    expect(active()).toBe('Alpha.md')
  })

  it('extends the selection with Shift and the arrow keys', async () => {
    ok(dir, 'click', row('Alpha.md'))
    await until(selected, (rows) => rows.join() === 'Alpha.md')
    ok(dir, 'press', 'Shift+ArrowDown')
    await until(selected, (rows) => rows.join() === 'Alpha.md,Beta.md')
    ok(dir, 'press', 'ArrowDown')
    await until(selected, (rows) => rows.length === 1 && rows[0] !== 'Alpha.md')
  })

  it('goes back to one row on a plain click', async () => {
    ok(dir, 'click', row('Beta.md'), '--mods', 'Mod')
    ok(dir, 'click', row('Gamma.md'))
    await until(selected, (rows) => rows.join() === 'Gamma.md')
  })
})

describe('acting on several rows', () => {
  it('moves every selected row with Move to… from the menu of one of them', async () => {
    ok(dir, 'click', row('Alpha.md'))
    ok(dir, 'click', row('Beta.md'), '--mods', 'Mod')
    await until(selected, (rows) => rows.join() === 'Alpha.md,Beta.md')
    ok(dir, 'click', row('Beta.md'), '--right')
    ok(dir, 'click', 'css=[role=menuitem] >> text=Move 2 items to…')
    await until(promptText, (text) => text.includes('Move 2 items to'))
    ok(dir, 'type', 'Shelf')
    ok(dir, 'press', 'Enter')
    await until(() => exists('Shelf/Alpha.md') && exists('Shelf/Beta.md'), (moved) => moved)
    expect(exists('Alpha.md') || exists('Beta.md')).toBe(false)
  })

  it('moves every selected row when one of them is dragged onto a folder', async () => {
    ok(dir, 'click', row('Gamma.md'))
    ok(dir, 'click', row('Delta.md'), '--mods', 'Mod')
    await until(selected, (rows) => rows.join() === 'Delta.md,Gamma.md')
    ok(dir, 'drag', row('Delta.md'), row('Box'))
    await until(() => exists('Box/Gamma.md') && exists('Box/Delta.md'), (moved) => moved)
  })

  it('acts only on a row outside the selection when that row is the one right-clicked', async () => {
    if (!evalIn<boolean>(`document.querySelector('.sidebar__list [data-path="Shelf"]').getAttribute('aria-expanded') === 'true'`)) ok(dir, 'click', row('Shelf'))
    await until(() => evalIn<boolean>(`document.querySelector('.sidebar__list [data-path="Shelf/Kept.md"]') !== null`), (shown) => shown)
    ok(dir, 'click', row('Shelf/Alpha.md'))
    ok(dir, 'click', row('Shelf/Beta.md'), '--mods', 'Mod')
    ok(dir, 'click', row('Shelf/Kept.md'), '--right')
    await until(selected, (rows) => rows.join() === 'Shelf/Kept.md')
    expect(evalIn<boolean>("[...document.querySelectorAll('[role=menuitem]')].some((item) => item.textContent.includes('Move to…'))")).toBe(true)
    ok(dir, 'press', 'Escape')
  })

  it('trashes every selected row with Delete after asking once, and brings them all back with Undo', async () => {
    ok(dir, 'click', row('Shelf/Alpha.md'))
    ok(dir, 'click', row('Shelf/Beta.md'), '--mods', 'Mod')
    ok(dir, 'click', row('Box'), '--mods', 'Mod')
    await until(selected, (rows) => rows.join() === 'Box,Shelf/Alpha.md,Shelf/Beta.md')
    ok(dir, 'dialogs', '--answer', '0')
    const result = ok(dir, 'press', 'Delete')
    await until(() => exists('Shelf/Alpha.md') || exists('Shelf/Beta.md') || exists('Box'), (any) => !any)
    expect(result.events.dialogs).toHaveLength(1)
    expect(result.events.dialogs[0].message).toMatch(/3 items/)
    // It names them, as VS Code's does, so what goes is plain before it goes.
    expect(result.events.dialogs[0].detail.split('\n')).toEqual(expect.arrayContaining(['Shelf/Alpha.md', 'Shelf/Beta.md', 'Box/']))
    const toasts = ok(dir, 'state', 'toasts').toasts as { message: string; action?: { label: string } }[]
    expect(toasts.filter((toast) => toast.action?.label === 'Undo')).toHaveLength(1)
    ok(dir, 'click', 'css=.toast >> text=Undo')
    await until(() => exists('Shelf/Alpha.md') && exists('Shelf/Beta.md') && exists('Box/Inside.md'), (back) => back)
  })

  it('trashes the rest when one row is already gone, counting only what went and naming the one that did not (decision 162)', async () => {
    await addNotes(dir, vault, { 'Rock.md': '# Rock\n', 'Sand.md': '# Sand\n', 'Clay.md': '# Clay\n' })
    await until(() => evalIn<boolean>(`document.querySelector('.sidebar__list [data-path="Sand.md"]') !== null`), (shown) => shown)
    ok(dir, 'click', row('Clay.md'))
    ok(dir, 'click', row('Rock.md'), '--mods', 'Mod')
    ok(dir, 'click', row('Sand.md'), '--mods', 'Mod')
    await until(selected, (rows) => rows.join() === 'Clay.md,Rock.md,Sand.md')
    fs.rmSync(path.join(vault, 'Rock.md'))
    ok(dir, 'dialogs', '--answer', '0')
    ok(dir, 'press', 'Delete')
    await until(() => exists('Clay.md') || exists('Sand.md'), (any) => !any)
    const messages = (): string[] => (ok(dir, 'state', 'toasts').toasts as { message: string }[]).map((toast) => toast.message)
    await until(messages, (all) => all.some((message) => message.startsWith('“Rock.md” is no longer there')))
    expect(messages()).toContain('2 items moved to the vault trash.')
    expect(messages()).not.toContain('3 items moved to the vault trash.')
  })
})

describe('what the selection holds', () => {
  const unique = (): string[] => [...new Set(selected())]
  const drawn = (relPath: string): boolean => evalIn<boolean>(`document.querySelector('.sidebar__list [data-path="${relPath}"]') !== null`)
  async function expand(folder: string): Promise<void> {
    if (!evalIn<boolean>(`document.querySelector('.sidebar__list [data-path="${folder}"]').getAttribute('aria-expanded') === 'true'`)) ok(dir, 'click', row(folder))
    await until(() => evalIn<boolean>(`document.querySelector('.sidebar__list [data-path="${folder}"]').getAttribute('aria-expanded') === 'true'`), (open) => open)
  }

  it('drops rows Collapse all hides, so Delete acts only on what is shown', async () => {
    await addNotes(dir, vault, { 'Fold/One.md': '# One\n', 'Fold/Two.md': '# Two\n', 'Loose.md': '# Loose\n', 'Stray.md': '# Stray\n', 'Pick/A.md': '# A\n', 'Pick/B.md': '# B\n', 'Pick/C.md': '# C\n' })
    await until(() => drawn('Fold'), (shown) => shown)
    await expand('Fold')
    ok(dir, 'click', row('Fold/One.md'))
    ok(dir, 'click', row('Fold/Two.md'), '--mods', 'Mod')
    await until(selected, (rows) => rows.join() === 'Fold/One.md,Fold/Two.md')
    ok(dir, 'click', 'label=Collapse all folders')
    await until(() => drawn('Fold/One.md'), (shown) => !shown)
    ok(dir, 'click', row('Loose.md'), '--mods', 'Mod')
    const result = ok(dir, 'press', 'Delete')
    await until(() => exists('Loose.md'), (there) => !there)
    expect(result.events.dialogs).toHaveLength(0)
    expect(exists('Fold/One.md') && exists('Fold/Two.md')).toBe(true)
  })

  it('drops rows the filter hides', async () => {
    await expand('Fold')
    ok(dir, 'click', row('Fold/One.md'))
    ok(dir, 'click', row('Stray.md'), '--mods', 'Mod')
    await until(selected, (rows) => rows.join() === 'Fold/One.md,Stray.md')
    ok(dir, 'click', 'label=Search notes')
    ok(dir, 'type', 'Stray')
    await until(() => drawn('Fold/One.md'), (shown) => !shown)
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'press', 'Backspace')
    await until(() => drawn('Fold/One.md'), (shown) => shown)
    expect(selected()).toEqual(['Stray.md'])
  })

  it('runs a Shift-click range in the tree when the note is also a favourite', async () => {
    ok(dir, 'call', 'toggleFavorite', '"Pick/C.md"')
    await expand('Pick')
    const lastCopy = (): number => evalIn<number>(`document.querySelectorAll('.sidebar__list [data-treerow][data-path="Pick/C.md"]').length`)
    await until(lastCopy, (copies) => copies === 2)
    ok(dir, 'click', row('Pick/A.md'))
    const point = evalIn<string>(
      `(() => { const r = [...document.querySelectorAll('.sidebar__list [data-treerow][data-path="Pick/C.md"]')].at(-1).getBoundingClientRect(); return Math.round(r.x + 40) + ',' + Math.round(r.y + r.height / 2) })()`
    )
    ok(dir, 'click', point, '--mods', 'Shift')
    await until(unique, (rows) => rows.includes('Pick/C.md'))
    expect(unique()).toEqual(['Pick/A.md', 'Pick/B.md', 'Pick/C.md'])
    ok(dir, 'call', 'toggleFavorite', '"Pick/C.md"')
    await until(lastCopy, (copies) => copies === 1)
  })

  it('goes back to the focused row on Escape', async () => {
    ok(dir, 'click', row('Pick/A.md'))
    ok(dir, 'click', row('Pick/B.md'), '--mods', 'Mod')
    await until(selected, (rows) => rows.join() === 'Pick/A.md,Pick/B.md')
    ok(dir, 'press', 'Escape')
    await until(selected, (rows) => rows.join() === 'Pick/B.md')
  })

  it('selects every row shown with ⌘A', async () => {
    const shown = evalIn<string[]>("[...new Set([...document.querySelectorAll('.sidebar__list [data-treerow][data-path]')].map((r) => r.dataset.path))].sort()")
    ok(dir, 'press', 'Mod+A')
    await until(unique, (rows) => rows.length > 1)
    expect(unique()).toEqual(shown)
    ok(dir, 'press', 'Escape')
    await until(selected, (rows) => rows.join() === 'Pick/B.md')
  })
})

describe('moving a folder into itself (decision 167)', () => {
  it('says which folder can’t go inside itself, and moves nothing', async () => {
    await addNotes(dir, vault, { 'Nest/In.md': '# In\n', 'Lone.md': '# Lone\n' })
    await until(() => evalIn<boolean>(`document.querySelector('.sidebar__list [data-path="Lone.md"]') !== null`), (shown) => shown)
    ok(dir, 'click', row('Lone.md'))
    ok(dir, 'click', row('Nest'), '--mods', 'Mod')
    await until(selected, (rows) => rows.join() === 'Lone.md,Nest')
    ok(dir, 'click', row('Nest'), '--right')
    ok(dir, 'click', 'css=[role=menuitem] >> text=Move 2 items to…')
    await until(promptText, (text) => text.includes('Move 2 items to'))
    ok(dir, 'type', 'Nest/Deeper')
    ok(dir, 'press', 'Enter')
    await until(promptText, (text) => text.includes('“Nest” can’t go inside itself.'))
    ok(dir, 'press', 'Escape')
    await until(promptText, (text) => text === '')
    expect(exists('Lone.md') && exists('Nest/In.md')).toBe(true)
  })
})

describe('trashing from the tree with the keyboard (decision 170)', () => {
  const focusedRow = (): string | null => evalIn("document.activeElement?.closest('[data-treerow]')?.dataset.path ?? null")

  it('keeps the keys in the tree, on the row that took the trashed one’s place, and Mod+Z brings it back', async () => {
    await addNotes(dir, vault, { 'Bin/One.md': '# One\n', 'Bin/Two.md': '# Two\n', 'Bin/Zed.md': '# Zed\n' })
    await until(() => evalIn<boolean>(`document.querySelector('.sidebar__list [data-path="Bin"]') !== null`), (shown) => shown)
    if (!evalIn<boolean>(`document.querySelector('.sidebar__list [data-path="Bin"]').getAttribute('aria-expanded') === 'true'`)) ok(dir, 'click', row('Bin'))
    await until(() => evalIn<boolean>(`document.querySelector('.sidebar__list [data-path="Bin/Two.md"]') !== null`), (shown) => shown)
    ok(dir, 'click', row('Bin/Two.md'))
    await until(focusedRow, (path) => path === 'Bin/Two.md')
    ok(dir, 'press', 'Delete')
    await until(() => exists('Bin/Two.md'), (there) => !there, 10_000)
    await until(focusedRow, (path) => path === 'Bin/Zed.md')
    ok(dir, 'press', 'Mod+Z')
    await until(() => exists('Bin/Two.md'), (there) => there, 10_000)
  })

  it('leaves Mod+Backspace and Mod+Z to the name box while a row is renamed, with a trash there to undo', async () => {
    ok(dir, 'click', row('Bin/Two.md'))
    await until(focusedRow, (path) => path === 'Bin/Two.md')
    ok(dir, 'press', 'Delete')
    await until(() => exists('Bin/Two.md'), (there) => !there, 10_000)
    ok(dir, 'click', row('Bin/One.md'))
    await until(focusedRow, (path) => path === 'Bin/One.md')
    ok(dir, 'press', 'F2')
    await until(() => evalIn<boolean>("document.activeElement?.tagName === 'INPUT'"), (inBox) => inBox)
    ok(dir, 'press', 'Mod+Backspace')
    ok(dir, 'press', 'Mod+Z')
    ok(dir, 'press', 'Escape')
    await new Promise((resolve) => setTimeout(resolve, 800))
    expect(exists('Bin/One.md')).toBe(true)
    expect(exists('Bin/Two.md')).toBe(false)
  })
})
