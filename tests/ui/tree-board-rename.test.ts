/**
 * A board is renamed and moved from the file tree, and its links and the cards that show it follow (PROGRESS.md
 * decision 579, the user's answer to the third audit's canvas-views 8). Nothing in Stone renamed or moved a board.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const card = (id: string, extra: object) => ({ id, x: 0, y: 0, width: 200, height: 100, ...extra })
const MAIN = JSON.stringify({ nodes: [card('t', { type: 'text', text: 'Main board' })], edges: [] })

beforeAll(() => {
  writeVault(vault, {
    'Boards/Main.canvas': MAIN,
    'Boards/Taken.canvas': JSON.stringify({ nodes: [], edges: [] }),
    'Other.canvas': JSON.stringify({ nodes: [card('c', { type: 'file', file: 'Boards/Main.canvas' })], edges: [] }),
    'Links.md': 'See [[Main.canvas]] and [[Boards/Main.canvas]].\n',
    'Archive/Old.md': '# Old\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const read = (relPath: string): string => fs.readFileSync(path.join(vault, relPath), 'utf8')
const exists = (relPath: string): boolean => fs.existsSync(path.join(vault, relPath))
const row = (relPath: string): string => `css=.sidebar [data-kind="board"][data-path="${relPath}"]`
/** Whether the tree draws a board's row. */
const drawn = (relPath: string) => (): boolean =>
  evalIn<boolean>(`Boolean(document.querySelector('.sidebar [data-kind="board"][data-path="${relPath}"]'))`)
const problem = (): string => evalIn<string>("document.querySelector('.treerow__error')?.textContent ?? ''")

describe('a board renamed and moved from the file tree (third audit, canvas-views 8)', () => {
  it('is renamed in its row, refusing a name another board has', async () => {
    const folderShown = (): boolean =>
      evalIn("Boolean(document.querySelector('.treerow--folder[data-path=\"Boards\"]'))")
    await until(folderShown, Boolean, 15_000)
    ok(dir, 'click', 'css=.sidebar .treerow--folder[data-path="Boards"] .treerow__open')
    await until(drawn('Boards/Main.canvas'), Boolean)
    ok(dir, 'click', row('Boards/Main.canvas'), '--right')
    ok(dir, 'click', 'text=Rename')
    expect(evalIn<string>("document.querySelector('.treerow__input')?.value ?? ''")).toBe('Main')
    ok(dir, 'type', 'Taken')
    expect(await until(problem, (text) => text !== '', 3000).catch(problem)).not.toBe('')
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', 'Plan\n')
    await until(() => exists('Boards/Plan.canvas'), Boolean, 10_000)
    expect(exists('Boards/Main.canvas')).toBe(false)
    expect(read('Boards/Plan.canvas')).toBe(MAIN)
    expect(await until(drawn('Boards/Plan.canvas'), Boolean, 5000)).toBe(true)
  })

  it('takes its links by name and by path, and the card on another board, with it', async () => {
    await until(() => read('Links.md'), (text) => text.includes('Plan'), 5000)
    expect(read('Links.md')).toBe('See [[Plan.canvas]] and [[Boards/Plan.canvas]].\n')
    expect(JSON.parse(read('Other.canvas')).nodes[0].file).toBe('Boards/Plan.canvas')
  })

  it('is renamed with F2 on its row', async () => {
    await until(drawn('Boards/Plan.canvas'), Boolean)
    evalIn(`document.querySelector('.sidebar [data-kind="board"][data-path="Boards/Plan.canvas"]').focus()`)
    ok(dir, 'press', 'F2')
    ok(dir, 'type', 'Roadmap\n')
    await until(() => exists('Boards/Roadmap.canvas'), Boolean, 10_000)
  })

  it('is moved to another folder from its menu', async () => {
    await until(drawn('Boards/Roadmap.canvas'), Boolean)
    ok(dir, 'click', row('Boards/Roadmap.canvas'), '--right')
    ok(dir, 'click', 'text=Move to…')
    ok(dir, 'type', 'Archive\n')
    await until(() => exists('Archive/Roadmap.canvas'), Boolean, 10_000)
    expect(JSON.parse(read('Other.canvas')).nodes[0].file).toBe('Archive/Roadmap.canvas')
  })

  it('is dragged onto a folder and lands in it', async () => {
    const archiveOpen = (): boolean =>
      evalIn("Boolean(document.querySelector('.sidebar [data-path=\"Archive/Old.md\"]'))")
    if (!archiveOpen()) ok(dir, 'click', 'css=.sidebar .treerow--folder[data-path="Archive"] .treerow__open')
    await until(drawn('Archive/Roadmap.canvas'), Boolean)
    ok(dir, 'drag', row('Archive/Roadmap.canvas'), 'css=.sidebar .treerow--folder[data-path="Boards"]')
    await until(() => exists('Boards/Roadmap.canvas'), Boolean, 10_000)
    expect(exists('Archive/Roadmap.canvas')).toBe(false)
    expect(JSON.parse(read('Other.canvas')).nodes[0].file).toBe('Boards/Roadmap.canvas')
  })
})
