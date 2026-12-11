/**
 * The vault search lists every match (friction log, nav 12; PROGRESS.md
 * decision 112). It showed a note's first four lines, marked only the first
 * match on each, put a count of the shown lines on the note (4 for a note with
 * 160), and marked nothing on an indented line.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const LONG = Array.from({ length: 40 }, () => 'maybe maybe maybe maybe').join('\n')

beforeAll(() => {
  writeVault(vault, {
    'Long.md': `${LONG}\n`,
    'Ship.md': 'Ship the search feature. The search must be fast.\n',
    'Indented.md': '# Indented\n\n    - find the search here\n',
    // One letter from "search": MiniSearch finds it, though it holds no match.
    'Starch.md': '# Starch\n\nPotato starch thickens the soup.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const hitOf = (note: string): string => `[...document.querySelectorAll('.hit')].find((h) => h.querySelector('.hit__path').textContent === ${JSON.stringify(note)})`
const rowsIn = (note: string): number => evalIn(`(${hitOf(note)})?.querySelectorAll('.hit__line').length ?? 0`)
const marksIn = (note: string): string[] => evalIn(`[...((${hitOf(note)})?.querySelectorAll('.hit__line mark') ?? [])].map((m) => m.textContent)`)
const countOf = (note: string): string => evalIn(`(${hitOf(note)})?.querySelector('.hit__count')?.textContent ?? ''`)

function searchFor(query: string): void {
  ok(dir, 'press', 'Escape')
  ok(dir, 'run', 'search')
  ok(dir, 'click', 'css=.searchview input')
  ok(dir, 'press', 'Mod+a')
  ok(dir, 'type', query)
}

describe('the vault search', () => {
  it('lists every match in a note, and counts them all on the note', async () => {
    searchFor('maybe')
    await until(() => rowsIn('Long'), (n) => n === 160)
    expect(countOf('Long')).toBe('160')
  })

  it('gives two matches on one line a row each, each marked', async () => {
    searchFor('search')
    await until(() => marksIn('Ship'), (marks) => marks.join() === 'search,search')
    expect(rowsIn('Ship')).toBe(2)
  })

  it('marks the match on an indented line', async () => {
    await until(() => marksIn('Indented'), (marks) => marks.join() === 'search')
  })

  it('counts only the matches, and lists a note with only similar words after the notes that hold the word (decision 176)', async () => {
    const summary = (): string => evalIn(`document.querySelector('.searchview__meta')?.textContent ?? ''`)
    await until(summary, (text) => text === '3 matches in 2 notes, and 1 note with similar words')
    const order = evalIn<string[]>(`[...document.querySelectorAll('.hit .hit__path')].map((p) => p.textContent)`)
    expect(order.at(-1)).toBe('Starch')
    expect(order.slice(0, -1).sort()).toEqual(['Indented', 'Ship'])
  })
})
