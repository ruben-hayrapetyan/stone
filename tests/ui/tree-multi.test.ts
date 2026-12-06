/**
 * Selecting several rows of the file tree (PROGRESS.md decision 121), as in
 * VS Code's explorer: Cmd- or Ctrl-click adds a row, Shift-click selects a
 * range, and moving or trashing then acts on all of them. Before, each note
 * had to be moved or deleted on its own.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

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
    const toasts = ok(dir, 'state', 'toasts').toasts as { message: string; action?: { label: string } }[]
    expect(toasts.filter((toast) => toast.action?.label === 'Undo')).toHaveLength(1)
    ok(dir, 'click', 'css=.toast >> text=Undo')
    await until(() => exists('Shelf/Alpha.md') && exists('Shelf/Beta.md') && exists('Box/Inside.md'), (back) => back)
  })
})
