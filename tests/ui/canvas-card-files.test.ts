/**
 * A board's toolbar adds pictures, PDFs, boards and web pages, not only notes (PROGRESS.md decision 610, the third
 * audit's canvas-views 24, built as the user chose on 2026-12-14). "Note card" offered notes alone, said "No note
 * matches" for a board, and nothing on the toolbar added a web page, though a board shows all of them.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const EMPTY = '{"nodes":[],"edges":[]}'
// The smallest PNG there is: one transparent pixel.
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

beforeAll(() => {
  writeVault(vault, { 'Other.canvas': EMPTY, 'Docs/Report.pdf': '%PDF-1.4\n%%EOF\n', 'Note.md': '# Note\n' })
  fs.writeFileSync(path.join(vault, 'beach.png'), Buffer.from(PIXEL, 'base64'))
  const old = new Date(Date.now() - 60_000)
  fs.utimesSync(path.join(vault, 'Other.canvas'), old, old)
  writeVault(vault, { 'Board.canvas': EMPTY })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Card {
  type: string
  file?: string
  url?: string
}

const board = (): Card[] =>
  (JSON.parse(fs.readFileSync(path.join(vault, 'Board.canvas'), 'utf8')) as { nodes: Card[] }).nodes
const PICKER = '[aria-label="Add a file to the canvas"]'
const offered = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('${PICKER} .palette__row')].map((row) => row.dataset.file)`)
    .value as string[]

async function pick(typed: string, file: string): Promise<void> {
  ok(dir, 'click', 'text=File card')
  ok(dir, 'type', typed)
  await until(offered, (shown) => shown[0] === file, 5000)
  ok(dir, 'press', 'Enter')
  await until(board, (cards) => cards.some((card) => card.file === file), 10_000)
}

describe('a board’s toolbar (third audit, canvas-views 24)', () => {
  it('offers the vault’s pictures, PDFs and other boards beside its notes, and not the board itself', async () => {
    ok(dir, 'run', 'view-canvas')
    const open = (): string =>
      ok(dir, 'eval', "document.querySelector('.canvasview select')?.value ?? ''").value as string
    await until(open, (board) => board === 'Board.canvas')
    ok(dir, 'click', 'text=File card')
    const shown = await until(offered, (files) => files.includes('beach.png'), 5000).catch(offered)
    ok(dir, 'press', 'Escape')
    // The vault every session starts with holds notes of its own as well.
    expect(shown).toEqual(expect.arrayContaining(['Docs/Report.pdf', 'Note.md', 'Other.canvas', 'beach.png']))
    expect(shown).not.toContain('Board.canvas')
  })

  it('adds a picture, a PDF and a board as cards', async () => {
    await pick('beach', 'beach.png')
    await pick('Report', 'Docs/Report.pdf')
    await pick('Other', 'Other.canvas')
    expect(board().map((card) => [card.type, card.file])).toEqual([
      ['file', 'beach.png'],
      ['file', 'Docs/Report.pdf'],
      ['file', 'Other.canvas']
    ])
  })

  it('adds a web page from the address typed, written as a web address', async () => {
    ok(dir, 'click', 'text=Web page card')
    ok(dir, 'type', 'example.org/page')
    ok(dir, 'press', 'Enter')
    const cards = await until(board, (now) => now.some((card) => card.type === 'link'), 10_000).catch(board)
    expect(cards.filter((card) => card.type === 'link').map((card) => card.url)).toEqual(['https://example.org/page'])
  })

  it('asks again, saying why, for an answer that is not a web address, and adds nothing until it is one', async () => {
    const links = (): number => board().filter((card) => card.type === 'link').length
    const before = links()
    ok(dir, 'click', 'text=Web page card')
    ok(dir, 'type', 'intranet')
    ok(dir, 'press', 'Enter')
    const why = (): string =>
      ok(dir, 'eval', "document.getElementById('prompt-error')?.textContent ?? ''").value as string
    expect(await until(why, (text) => text !== '', 5000).catch(why)).toContain('not a web address')
    expect(links()).toBe(before)
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'https://example.com')
    ok(dir, 'press', 'Enter')
    const cards = await until(board, (now) => now.filter((card) => card.type === 'link').length > before, 10_000)
    expect(cards.filter((card) => card.type === 'link').map((card) => card.url)).toContain('https://example.com')
  })
})
