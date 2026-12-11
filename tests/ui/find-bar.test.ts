/**
 * Finding and replacing in a note (PROGRESS.md decision 101): Stone's own find
 * bar, with a count, finding inside a selection, and replacing while keeping
 * each match's capitalisation.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault, KEYS } from './ctl'

const { dir, vault } = newSession()
const NOTE = 'quokka one\nQuokka two\nQUOKKA three\nquokka four\n'

beforeAll(() => {
  writeVault(vault, { 'Find.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  relPath: string
  content: string
  selection: { from: number; to: number; line: number } | null
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const doc = (): Doc => ok(dir, 'doc') as Doc
const bar = '.panes__pane[data-active="true"] .cm-find'
const count = (): string => evalIn(`document.querySelector('${bar} .cm-find__count')?.innerText ?? ''`)
const pressed = (label: string): boolean => evalIn(`document.querySelector('${bar} [aria-label="${label}"]')?.getAttribute('aria-pressed') === 'true'`)
const focusedLabel = (): string => evalIn(`document.activeElement?.getAttribute('aria-label') ?? ''`)
const onDisk = (): string => fs.readFileSync(path.join(vault, 'Find.md'), 'utf8')

async function reset(): Promise<void> {
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', '"Find.md"', '{"keep":true}')
  await until(() => doc(), (d) => d.relPath === 'Find.md' && d.content !== null)
  ok(dir, 'select', '0', '--text', NOTE)
}

describe('the find bar', () => {
  it('opens on Mod+F with the field ready, and goes to the first match as you type, counting them', async () => {
    await reset()
    ok(dir, 'select', '3')
    ok(dir, 'press', 'Mod+F')
    await until(focusedLabel, (label) => label === 'Find')
    ok(dir, 'type', 'quokka')
    await until(count, (text) => text === '2 of 4')
    expect(doc().selection).toMatchObject({ from: 11, to: 17 })
  })

  it('steps to the next match on Enter and back on Shift+Enter, round from the end', async () => {
    ok(dir, 'press', 'Enter')
    await until(count, (text) => text === '3 of 4')
    ok(dir, 'press', 'Enter')
    ok(dir, 'press', 'Enter')
    await until(count, (text) => text === '1 of 4')
    ok(dir, 'press', 'Shift+Enter')
    await until(count, (text) => text === '4 of 4')
  })

  it('matches case when asked, and says when nothing matches', async () => {
    ok(dir, 'click', `css=${bar} [aria-label="Match case"]`)
    await until(count, (text) => text.endsWith('of 2') || text === '2 results')
    expect(pressed('Match case')).toBe(true)
    ok(dir, 'click', `css=${bar} [aria-label="Find"]`)
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'wombat')
    await until(count, (text) => text === 'No results')
    ok(dir, 'click', `css=${bar} [aria-label="Match case"]`)
  })

  it('closes on Escape and gives the note back its caret', async () => {
    ok(dir, 'press', 'Escape')
    await until(() => evalIn<number>(`document.querySelectorAll('${bar}').length`), (n) => n === 0)
    expect(evalIn<boolean>(`document.activeElement?.classList.contains('cm-content') ?? false`)).toBe(true)
  })
})

describe('finding in a selection', () => {
  it('finds only inside what was selected when it was turned on, and replaces only there', async () => {
    await reset()
    ok(dir, 'select', '11', '35')
    ok(dir, 'press', 'Mod+F')
    await until(focusedLabel, (label) => label === 'Find')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'quokka')
    ok(dir, 'press', KEYS.findInSelection)
    await until(() => pressed('Find in selection'), (on) => on)
    await until(count, (text) => text.endsWith('of 2') || text === '2 results')
    ok(dir, 'press', 'Mod+Alt+F')
    await until(focusedLabel, (label) => label === 'Replace')
    ok(dir, 'type', 'wallaby')
    ok(dir, 'click', `css=${bar} [aria-label="Replace all"]`)
    await until(() => doc().content, (text) => text === 'quokka one\nwallaby two\nwallaby three\nquokka four\n')
  })

  it('undoes a replace-all in one step', async () => {
    ok(dir, 'click', `css=.panes__pane[data-active="true"] .cm-content`)
    ok(dir, 'press', 'Mod+Z')
    await until(() => doc().content, (text) => text === NOTE)
  })
})

describe('replacing while keeping case', () => {
  it('gives each replacement the capitalisation of the match it replaces', async () => {
    await reset()
    ok(dir, 'press', 'Mod+Alt+F')
    await until(focusedLabel, (label) => label === 'Replace')
    ok(dir, 'click', `css=${bar} [aria-label="Find"]`)
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'quokka')
    if (pressed('Find in selection')) ok(dir, 'click', `css=${bar} [aria-label="Find in selection"]`)
    ok(dir, 'click', `css=${bar} [aria-label="Replace"]`)
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'wallaby')
    ok(dir, 'press', KEYS.keepCase)
    await until(() => pressed('Keep case'), (on) => on)
    ok(dir, 'click', `css=${bar} [aria-label="Replace all"]`)
    await until(() => doc().content, (text) => text === 'wallaby one\nWallaby two\nWALLABY three\nwallaby four\n')
    await until(onDisk, (text) => text === 'wallaby one\nWallaby two\nWALLABY three\nwallaby four\n', 10_000)
  })

  it('replaces one match at a time, going on to the next', async () => {
    await reset()
    ok(dir, 'press', 'Mod+Alt+F')
    ok(dir, 'click', `css=${bar} [aria-label="Find"]`)
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'quokka')
    await until(count, (text) => text === '1 of 4')
    ok(dir, 'click', `css=${bar} [aria-label="Replace this match"]`)
    await until(() => doc().content, (text) => text.startsWith('wallaby one\nQuokka two'))
    await until(count, (text) => text === '1 of 3')
    ok(dir, 'click', `css=${bar} [aria-label="Replace this match"]`)
    // Keep case is off in a newly opened bar.
    await until(() => doc().content, (text) => text.startsWith('wallaby one\nwallaby two\nQUOKKA'))
  })
})

describe('what the bar starts from', () => {
  const findText = (): string => evalIn(`document.querySelector('${bar} [aria-label="Find"]')?.value ?? ''`)

  it('starts from the word at the caret, counting its matches, and leaves the caret where it was', async () => {
    await reset()
    ok(dir, 'select', '19')
    ok(dir, 'press', 'Mod+F')
    await until(focusedLabel, (label) => label === 'Find')
    await until(findText, (text) => text === 'two')
    await until(count, (text) => text === '1 result')
    expect(doc().selection).toMatchObject({ from: 19, to: 19 })
  })

  it('has that word selected in the field, so typing replaces it', async () => {
    ok(dir, 'type', 'four')
    await until(findText, (text) => text === 'four')
  })

  it('keeps the last search when no word is beside the caret', async () => {
    ok(dir, 'press', 'Escape')
    ok(dir, 'select', '47')
    ok(dir, 'press', 'Mod+F')
    await until(focusedLabel, (label) => label === 'Find')
    expect(findText()).toBe('four')
  })

  it('starts Replace from the word at the caret too', async () => {
    ok(dir, 'press', 'Escape')
    ok(dir, 'select', '31')
    ok(dir, 'press', 'Mod+Alt+F')
    await until(focusedLabel, (label) => label === 'Replace')
    await until(findText, (text) => text === 'three')
  })
})
