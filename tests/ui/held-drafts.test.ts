/**
 * What is typed in a field and not yet left is kept by ⌘W, ⌘S, a key to another view and Quit (third audit, editor 1
 * and canvas-views 2). A table cell, a canvas text card and a view's cell each wrote what was typed only when the field
 * lost focus, and none of those take it: the tab closed, the view changed, or Stone quit, and the words were gone.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const TABLE = 'Above.\n\n| Name | Qty |\n| --- | --- |\n| Apples | 3 |\n'
const JOB = '---\nstatus: open\n---\n\nThe fence.\n'

beforeAll(() => {
  const card = { id: 'work', type: 'text', text: 'Work board', x: 0, y: 0, width: 280, height: 160 }
  const other = { ...card, id: 'home', text: 'Home board', x: 400 }
  writeVault(vault, {
    'Close.md': TABLE,
    'Save.md': TABLE,
    'Jobs/Paint.md': JOB,
    'Board.canvas': JSON.stringify({ nodes: [card, other], edges: [] })
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const read = (relPath: string): string => fs.readFileSync(path.join(vault, relPath), 'utf8')
/** The file once it holds `text`, or as it stands after `ms`. */
const holding = (relPath: string, text: string, ms: number): Promise<string> =>
  until(() => read(relPath), (now) => now.includes(text), ms).catch(() => read(relPath))
const FIRST_CELL = 'css=.note[data-focused="true"] [data-row="1"][data-col="0"]'

async function typeInTableCell(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(() => evalIn<boolean>(`Boolean(document.querySelector('${FIRST_CELL.slice(4)}'))`), Boolean)
  ok(dir, 'click', FIRST_CELL)
  await until(() => evalIn<string | undefined>('document.activeElement.dataset.row'), (row) => row === '1')
  ok(dir, 'press', 'End')
  ok(dir, 'type', ' typed')
}

async function typeInTextCard(id: string): Promise<void> {
  const text = `[data-node-id="${id}"] .cnode__text`
  ok(dir, 'run', 'view-canvas')
  await until(() => evalIn<boolean>(`Boolean(document.querySelector('${text}'))`), Boolean)
  ok(dir, 'click', `css=${text}`, '--double')
  await until(() => evalIn<string>('document.activeElement.className'), (name) => name.includes('cnode__editor'))
  ok(dir, 'press', 'End')
  ok(dir, 'type', ' and more')
}

describe('typing in a table cell not yet left (third audit, editor 1)', () => {
  it('is kept when ⌘W closes the tab', async () => {
    await typeInTableCell('Close.md')
    ok(dir, 'press', 'Mod+w')
    expect(await holding('Close.md', 'Apples typed', 5000)).toContain('Apples typed')
  })

  it('is written by ⌘S, and the caret stays in the cell', async () => {
    await typeInTableCell('Save.md')
    ok(dir, 'press', 'Mod+s')
    expect(await holding('Save.md', 'Apples typed', 3000)).toContain('Apples typed')
    expect(evalIn<string | undefined>('document.activeElement.dataset.row')).toBe('1')
  })
})

describe('typing in a view’s cell or a canvas card not yet left (third audit, canvas-views 2)', () => {
  it('is kept in a view’s cell when a key opens the notes', async () => {
    const view = { id: 'jobs', name: 'Jobs', icon: '', kind: 'table', source: 'notes', folder: 'Jobs', filters: [] }
    ok(dir, 'call', 'saveView', JSON.stringify({ ...view, sorts: [], groupBy: null, columns: ['title', 'status'] }))
    ok(dir, 'run', 'view-views')
    await until(() => evalIn<number>("document.querySelectorAll('.dbtable tbody tr').length"), (rows) => rows === 1)
    ok(dir, 'click', 'css=.dbtable tbody tr:nth-child(1) td:nth-child(2)')
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', 'done')
    ok(dir, 'press', 'Mod+1')
    expect(await holding('Jobs/Paint.md', 'status: done', 5000)).toBe(JOB.replace('status: open', 'status: done'))
  })

  it('is kept in a canvas text card when a key opens the notes', async () => {
    await typeInTextCard('work')
    ok(dir, 'press', 'Mod+1')
    expect(await holding('Board.canvas', 'Work board and more', 5000)).toContain('Work board and more')
  })

  it('is kept in a canvas text card when Stone quits', async () => {
    await typeInTextCard('home')
    ctl(dir, 'quit')
    expect(read('Board.canvas')).toContain('Home board and more')
  })
})
