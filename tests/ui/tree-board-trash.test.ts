/**
 * A board is moved to the trash from the file tree, by its menu or the Delete key, and Undo brings it back (PROGRESS.md
 * decision 578, the user's answer to the third audit's canvas-views 8). Nothing in Stone deleted a board: the canvas
 * view had no Delete, and the tree did not list boards.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const CARD = { id: 'a', type: 'text', text: 'A', x: 0, y: 0, width: 100, height: 60 }
const BOARD = JSON.stringify({ nodes: [CARD], edges: [] })

beforeAll(() => {
  writeVault(vault, { 'Boards/Main.canvas': BOARD, 'Boards/Keep.canvas': BOARD, 'Boards/Other.canvas': BOARD })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const boardRows = (): string[] =>
  evalIn<string[]>("[...document.querySelectorAll('.sidebar [data-kind=\"board\"]')].map((row) => row.dataset.path)")
const onDisk = (name: string): boolean => fs.existsSync(path.join(vault, 'Boards', name))
const trashed = (): string[] =>
  fs.readdirSync(path.join(vault, '.trash')).filter((name) => !name.startsWith('.') && !name.endsWith('.origin'))
const row = (name: string): string => `css=.sidebar [data-kind="board"][data-path="Boards/${name}"]`

describe('a board moved to the trash from the file tree (third audit, canvas-views 8)', () => {
  it('goes from its menu, under its own name, and comes back with Undo', async () => {
    const folderShown = (): boolean =>
      evalIn("Boolean(document.querySelector('.treerow--folder[data-path=\"Boards\"]'))")
    await until(folderShown, Boolean, 15_000)
    ok(dir, 'click', 'css=.sidebar .treerow--folder[data-path="Boards"] .treerow__open')
    await until(boardRows, (rows) => rows.length === 3)
    ok(dir, 'click', row('Main.canvas'), '--right')
    ok(dir, 'click', 'text=Move to trash')
    await until(() => onDisk('Main.canvas'), (there) => !there)
    expect(trashed()).toEqual([expect.stringMatching(/^Main \d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.canvas$/)])
    await until(boardRows, (rows) => !rows.includes('Boards/Main.canvas'))
    ok(dir, 'click', 'css=.toast >> text=Undo')
    await until(() => onDisk('Main.canvas'), Boolean)
    expect(fs.readFileSync(path.join(vault, 'Boards/Main.canvas'), 'utf8')).toBe(BOARD)
    expect(await until(boardRows, (rows) => rows.includes('Boards/Main.canvas'))).toContain('Boards/Main.canvas')
  })

  it('goes with the Delete key on its row, the row below taking the keys', async () => {
    ok(dir, 'run', 'view-notes')
    ok(dir, 'eval', "document.querySelector('.sidebar [data-path=\"Boards/Keep.canvas\"]').focus()")
    ok(dir, 'press', 'Delete')
    await until(() => onDisk('Keep.canvas'), (there) => !there)
    expect(onDisk('Main.canvas')).toBe(true)
    const focused = (): string => evalIn('document.activeElement?.dataset?.path ?? ""')
    expect(await until(focused, (at) => at === 'Boards/Main.canvas', 3000).catch(focused)).toBe('Boards/Main.canvas')
  })
})
