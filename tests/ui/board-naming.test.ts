/**
 * A new board is named where it is made, as a note is (PROGRESS.md decision 581, the last part of the user's answer to
 * the third audit's canvas-views 8). "+ Canvas" made `Canvas.canvas`, then `Canvas 2.canvas`, without asking, and
 * listed both as "Canvas"; a folder in the tree had no way to make one.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Boards/Main.canvas': JSON.stringify({ nodes: [], edges: [] }),
    'Boards/About.md': '# About\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const exists = (relPath: string): boolean => fs.existsSync(path.join(vault, relPath))
const boardsOnDisk = (folder = ''): string[] =>
  fs.readdirSync(path.join(vault, folder)).filter((name) => name.endsWith('.canvas'))
const shownBoard = (): string => evalIn<string>("document.querySelector('.canvasview select')?.value ?? ''")
const listed = (): string[] =>
  evalIn<string[]>("[...document.querySelectorAll('.canvasview select option')].map((option) => option.textContent)")
const problem = (): string => evalIn<string>("document.querySelector('[role=\"alert\"]')?.textContent ?? ''")
const field = (label: string): boolean =>
  evalIn<boolean>(`Boolean(document.querySelector('input[aria-label="${label}"]'))`)
/** Clicks the canvas view's button for a new board, found by what it says. */
const clickNewBoard = async (): Promise<void> => {
  ok(dir, 'run', 'view-canvas')
  await until(() => evalIn<boolean>("Boolean(document.querySelector('.canvasview__head'))"), Boolean, 10_000)
  const buttons = "[...document.querySelectorAll('.canvasview__head button')]"
  evalIn(`${buttons}.find((b) => b.textContent.trim() === 'Canvas').click(); true`)
}

describe('a new board, named where it is made (third audit, canvas-views 8)', () => {
  it('is named in the tree from a folder’s menu, refused a name a board there has, and opens', async () => {
    const folderShown = (): boolean =>
      evalIn("Boolean(document.querySelector('.sidebar .treerow--folder[data-path=\"Boards\"]'))")
    await until(folderShown, Boolean, 15_000)
    ok(dir, 'click', 'css=.sidebar .treerow--folder[data-path="Boards"]', '--right')
    ok(dir, 'click', 'text=New board here')
    expect(await until(() => field('Name of the new board'), Boolean, 5000)).toBe(true)
    ok(dir, 'type', 'main')
    expect(await until(problem, (text) => text !== '', 3000)).toBe('There’s already a board called “Main” here.')
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', 'Plan\n')
    await until(() => exists('Boards/Plan.canvas'), Boolean, 10_000)
    expect(await until(shownBoard, (value) => value === 'Boards/Plan.canvas', 10_000)).toBe('Boards/Plan.canvas')
  })

  it('is named in the canvas view, and listed by that name', async () => {
    await clickNewBoard()
    expect(await until(() => field('Name of the new board'), Boolean, 5000)).toBe(true)
    ok(dir, 'type', 'Ideas\n')
    await until(() => exists('Ideas.canvas'), Boolean, 10_000)
    expect(await until(shownBoard, (value) => value === 'Ideas.canvas', 10_000)).toBe('Ideas.canvas')
    expect(listed()).toContain('Ideas')
    expect(listed()).not.toContain('Canvas')
  })

  it('is not made when the name is put away with Escape', async () => {
    const before = boardsOnDisk()
    await clickNewBoard()
    expect(await until(() => field('Name of the new board'), Boolean, 5000)).toBe(true)
    ok(dir, 'type', 'Never')
    ok(dir, 'press', 'Escape')
    await until(() => field('Name of the new board'), (shown) => !shown, 5000)
    expect(boardsOnDisk()).toEqual(before)
  })
})
