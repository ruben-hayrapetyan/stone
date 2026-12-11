/**
 * The canvas, driven through the real app. Delete or Backspace on a selected
 * card removed it and the lines that touched it, with nothing to bring them
 * back, so a card's text was lost to one stray key (PROGRESS.md decision 181).
 * The picker for a note card listed the first 200 notes by their headings, with
 * no field to type in, so two notes headed alike looked the same and the rest of
 * a larger vault could not be put on a canvas (decision 182).
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const BOARD = {
  nodes: [
    { id: 'idea', type: 'text', text: 'First idea', x: 0, y: 0, width: 250, height: 100 },
    { id: 'next', type: 'text', text: 'What follows', x: 400, y: 0, width: 250, height: 100 }
  ],
  edges: [{ id: 'link', fromNode: 'idea', fromSide: 'right', toNode: 'next', toSide: 'left' }]
}

const BULK = Object.fromEntries(Array.from({ length: 210 }, (_, i) => [`Bulk/Entry ${i}.md`, `# Entry ${i}\n`]))

beforeAll(() => {
  writeVault(vault, {
    ...BULK,
    'Note.md': '# Note\n',
    'Plans/Lines.md': '# Lines\n',
    'Archive/Old lines.md': '# Lines\n',
    'Board.canvas': JSON.stringify(BOARD, null, 2)
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Board {
  nodes: { id: string; text?: string; file?: string }[]
  edges: { id: string }[]
}

const board = (): Board => JSON.parse(fs.readFileSync(path.join(vault, 'Board.canvas'), 'utf8')) as Board
const ids = (items: { id: string }[]): string[] => items.map((item) => item.id).sort()

describe('the canvas', () => {
  it('brings back a deleted card and its lines from the toast’s Undo (decision 181)', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => ok(dir, 'eval', `document.querySelector('[data-node-id="next"]') !== null`).value, Boolean)
    ok(dir, 'click', 'css=[data-node-id="next"]')
    ok(dir, 'press', 'Backspace')
    await until(board, (now) => now.nodes.length === 1, 10_000)
    expect(board().edges).toEqual([])

    ok(dir, 'click', 'css=.toasts > .toast:last-child >> text=Undo')
    const back = await until(board, (now) => now.nodes.length === 2, 10_000)
    expect(ids(back.nodes)).toEqual(['idea', 'next'])
    expect(back.nodes.find((node) => node.id === 'next')?.text).toBe('What follows')
    expect(ids(back.edges)).toEqual(['link'])
  })

  const PICKER = '[aria-label="Add a note to the canvas"]'
  const pickerRows = (): string[][] =>
    ok(dir, 'eval', `[...document.querySelectorAll('${PICKER} .palette__row')].map((row) => [
      [...row.querySelector('.palette__label').childNodes].filter((n) => !n.classList?.contains('palette__sub')).map((n) => n.textContent).join(''),
      row.querySelector('.palette__sub')?.textContent ?? ''
    ])`).value as string[][]
  const files = (): string[] => board().nodes.flatMap((node) => (node.file ? [node.file] : []))

  it('names the notes it offers by file and folder, and adds the one typed with Enter (decision 182)', async () => {
    ok(dir, 'click', 'text=Note card')
    ok(dir, 'type', 'lines')
    await until(pickerRows, (rows) => rows.length === 2)
    expect(pickerRows()).toEqual([
      ['Lines', 'Plans'],
      ['Old lines', 'Archive']
    ])
    ok(dir, 'press', 'ArrowDown')
    ok(dir, 'press', 'Enter')
    await until(files, (now) => now.length === 1, 10_000)
    expect(files()).toEqual(['Archive/Old lines.md'])
    expect(ok(dir, 'eval', `document.querySelector('${PICKER}') === null`).value).toBe(true)
  })

  it('reaches every note of a large vault, and closes with Escape', async () => {
    ok(dir, 'click', 'text=Note card')
    ok(dir, 'type', 'entry 209')
    await until(pickerRows, (rows) => rows[0]?.[0] === 'Entry 209')
    ok(dir, 'press', 'Escape')
    await until(() => ok(dir, 'eval', `document.querySelector('${PICKER}') === null`).value, Boolean)
    ok(dir, 'click', 'text=Note card')
    ok(dir, 'type', 'entry 209')
    await until(pickerRows, (rows) => rows[0]?.[0] === 'Entry 209')
    ok(dir, 'press', 'Enter')
    await until(files, (now) => now.includes('Bulk/Entry 209.md'), 10_000)
  })
})
