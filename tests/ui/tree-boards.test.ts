/**
 * Boards are listed in the file tree, each in its folder among the notes, and open from it in the canvas view
 * (PROGRESS.md decision 577, the user's answer to the third audit's canvas-views 8). The tree listed only notes and
 * folders, so `Boards/` read as empty and a board could be found only in the canvas view's own list.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const BOARD = JSON.stringify({ nodes: [], edges: [] })

beforeAll(() => {
  writeVault(vault, { 'Plan.md': '# Plan\n', 'Boards/Main.canvas': BOARD, 'Atlas.canvas': BOARD })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const MINE = /^(Boards|Atlas|Plan)/
/** The tree's rows for this scenario's files in order, each as its kind and path; the vault starts with others. */
const rows = (): string[] =>
  evalIn<string[]>(
    "[...document.querySelectorAll('.sidebar [data-treerow][data-kind]')]" +
      '.map((row) => `${row.dataset.kind} ${row.dataset.path}`)'
  ).filter((row) => MINE.test(row.split(' ')[1]))

describe('boards in the file tree (third audit, canvas-views 8)', () => {
  it('are listed in their folders, among the notes by name', async () => {
    await until(rows, (found) => found.includes('folder Boards'), 15_000)
    ok(dir, 'click', 'css=.sidebar .treerow--folder[data-path="Boards"] .treerow__open')
    const shown = await until(rows, (found) => found.some((row) => row.startsWith('board')), 15_000).catch(rows)
    expect(shown).toEqual(['folder Boards', 'board Boards/Main.canvas', 'board Atlas.canvas', 'note Plan.md'])
  })

  it('open in the canvas view on a click', async () => {
    ok(dir, 'click', 'css=.sidebar [data-kind="board"][data-path="Boards/Main.canvas"]')
    const board = (): string => evalIn<string>("document.querySelector('.canvasview select')?.value ?? ''")
    expect(await until(board, (value) => value !== '', 15_000)).toBe('Boards/Main.canvas')
  })

  it('come and go as boards are made and deleted on disk', async () => {
    ok(dir, 'run', 'view-notes')
    fs.writeFileSync(path.join(vault, 'Boards', 'Second.canvas'), BOARD)
    await until(rows, (found) => found.includes('board Boards/Second.canvas'), 10_000)
    fs.rmSync(path.join(vault, 'Atlas.canvas'))
    expect(await until(rows, (found) => !found.includes('board Atlas.canvas'), 10_000).catch(rows)).toEqual([
      'folder Boards',
      'board Boards/Main.canvas',
      'board Boards/Second.canvas',
      'note Plan.md'
    ])
  })
})
