/**
 * Quick open finds a note whose file name holds an accent written apart from its letter, by a name typed on a Mac
 * (PROGRESS.md decision 283). It compared names as written, so typing "café" listed nothing for such a file.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Recipes/cafe\u0301 notes.md': 'Recipes for the day.\n', 'Places/\u0130zmir.md': 'By the sea.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** Each row's name without its folder, and the part of it highlighted. */
const rows = (): { name: string; hit: string }[] =>
  evalIn(`[...document.querySelectorAll('.palette__row .palette__label')].map((label) => ({
    name: [...label.childNodes].filter((node) => !node.classList?.contains('palette__sub')).map((node) => node.textContent).join(''),
    hit: [...label.querySelectorAll('.palette__hit')].map((node) => node.textContent).join('|')
  }))`)

describe('quick open, a name typed composed (decision 283)', () => {
  it('lists the note named decomposed, its accent highlighted with its letter', async () => {
    await until(() => evalIn<{ relPath: string }[]>('window.stone.notes.list()').length, (count) => count >= 4)
    ok(dir, 'press', 'Mod+P')
    await until(() => evalIn<boolean>("document.activeElement?.closest('.palette') !== null"), (inside) => inside)
    ok(dir, 'type', 'caf\u00e9')
    const [first] = await until(rows, (shown) => shown.length > 0, 5000)
    expect(first).toEqual({ name: 'cafe\u0301 notes', hit: 'cafe\u0301' })
  })
})

describe('quick open, a name with a dotted capital I (decision 287)', () => {
  it('highlights the letters typed, not the ones after them', async () => {
    ok(dir, 'press', 'Escape')
    ok(dir, 'press', 'Mod+P')
    await until(() => evalIn<boolean>("document.activeElement?.closest('.palette') !== null"), (inside) => inside)
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'izm')
    const [first] = await until(rows, (shown) => shown.length > 0 && shown[0].name.endsWith('zmir'), 5000)
    expect(first).toEqual({ name: '\u0130zmir', hit: '\u0130zm' })
  })
})
