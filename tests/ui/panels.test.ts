/**
 * The window's parts as rounded cards (PROGRESS.md decision 107): the
 * sidebar, each editor pane, the terminal and the inspector each have rounded
 * corners and a gap around them, and the resizers in those gaps still work.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  process.env.SHELL = '/bin/sh'
  writeVault(vault, { 'Alpha.md': 'Alpha\n', 'Beta.md': 'Beta\n' })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ theme: 'dark' }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Card {
  name: string
  radius: number
  left: number
  top: number
  right: number
  bottom: number
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

const CARDS = ['.sidebar', '.panes__pane', '.terminal-panel', '.inspector']

function cards(): Card[] {
  return evalIn<Card[]>(`${JSON.stringify(CARDS)}.flatMap((selector) => [...document.querySelectorAll(selector)].map((el, i) => {
    const box = el.getBoundingClientRect()
    return { name: selector + ' ' + i, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius), left: box.left, top: box.top, right: box.right, bottom: box.bottom }
  }))`)
}

const touching = (a: Card, b: Card): boolean =>
  a.left < b.right + 4 && b.left < a.right + 4 && a.top < b.bottom + 4 && b.top < a.bottom + 4

describe('the window’s parts', () => {
  it('are rounded cards: the sidebar, both panes of a split, the terminal and the inspector', async () => {
    ok(dir, 'call', 'openNote', '"Alpha.md"', '{"keep":true}')
    ok(dir, 'run', 'split')
    ok(dir, 'press', 'Ctrl+`')
    await until(() => cards().map((card) => card.name.split(' ')[0]), (names) => CARDS.every((name) => names.includes(name)) && names.filter((n) => n === '.panes__pane').length === 2, 15_000)
    const square = cards().filter((card) => card.radius < 6)
    expect(square).toEqual([])
  })

  it('show the terminal on the panel’s own colour, with no black strip under its last row', async () => {
    const viewport = (): string => evalIn(`getComputedStyle(document.querySelector('.terminal-panel .xterm-viewport')).backgroundColor`)
    await until(viewport, (colour) => colour === 'rgba(0, 0, 0, 0)')
  })

  it('never touch one another', () => {
    const list = cards()
    const pairs = list.flatMap((a, i) => list.slice(i + 1).filter((b) => touching(a, b)).map((b) => `${a.name} / ${b.name}`))
    expect(pairs).toEqual([])
  })

  it('still resize from the gaps between them', async () => {
    const width = (): number => evalIn(`document.querySelector('.sidebar').getBoundingClientRect().width`)
    const before = width()
    const bar = evalIn<{ x: number; y: number }>(`(() => { const b = document.querySelector('.colresizer').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) } })()`)
    ok(dir, 'drag', `${bar.x},${bar.y}`, `${bar.x + 60},${bar.y}`, '--steps', '6')
    await until(width, (after) => Math.abs(after - before - 60) <= 4)
  })
})
