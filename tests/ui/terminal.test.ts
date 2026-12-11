/**
 * The terminal panel (PROGRESS.md decision 104): Ctrl+` shows and hides it,
 * it opens in the vault folder or a note's folder, each terminal is a tab,
 * and closing a tab or exiting its shell ends it. The shell is /bin/sh, so
 * the user's own profile plays no part.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  process.env.SHELL = '/bin/sh'
  writeVault(vault, { 'Top.md': 'Top\n', 'Projects/Alpha/Plan.md': 'Plan\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const view = '.terminal-panel__view:not([hidden])'
const screen = (): string => evalIn(`document.querySelector('${view} .xterm-rows')?.innerText ?? ''`)
const tabs = (): string[] =>
  evalIn(`[...document.querySelectorAll('.terminal-panel__tab')].map((t) => t.querySelector('.terminal-panel__name').innerText + (t.getAttribute('aria-selected') === 'true' ? '*' : ''))`)
// A hidden panel stays in the page, so each terminal keeps what it printed.
const panelShown = (): boolean => evalIn(`document.querySelector('.terminal-panel:not([hidden])') !== null`)
const typingInTerminal = (): boolean => evalIn(`document.activeElement?.closest('.terminal-panel') !== null`)
const realVault = fs.realpathSync(vault)
const shows = (folder: string) => (text: string): boolean => text.includes(path.join(realVault, folder)) || text.includes(path.join(vault, folder))

async function open(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"keep":true}')
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
}

describe('the terminal panel', () => {
  it('opens on Ctrl+` in the vault folder, ready to type in, and runs what is typed', async () => {
    await open('Top.md')
    expect(panelShown()).toBe(false)
    ok(dir, 'press', 'Ctrl+`')
    await until(tabs, (list) => list.join() === 'sh*', 15_000)
    await until(typingInTerminal, (yes) => yes)
    ok(dir, 'type', 'pwd\n')
    await until(screen, shows(''), 15_000)
  })

  it('tells the shell how big the panel is', async () => {
    const size = evalIn<string>(`(() => { const v = document.querySelector('${view}'); return v.dataset.rows + ' ' + v.dataset.cols })()`)
    expect(size).toMatch(/^\d+ \d+$/)
    ok(dir, 'type', 'stty size\n')
    await until(screen, (text) => text.includes(size), 10_000)
  })

  it('draws a full line inside the panel, the last character included', async () => {
    // The app's tightened letter spacing once made xterm pad every character, so rows overran the screen.
    ok(dir, 'type', 'clear; i=0; while [ $i -lt $(tput cols) ]; do printf =; i=$((i+1)); done; echo\n')
    // Null until the row is drawn; NaN would arrive as undefined, which once ended the wait too early.
    const overrun = (): number | null =>
      evalIn<number | null>(
        `(() => { const v = document.querySelector('${view}'); const rows = [...v.querySelectorAll('.xterm-rows > div')]; const full = rows.find((row) => row.textContent.trim() === '='.repeat(Number(v.dataset.cols))); return full ? full.scrollWidth - v.querySelector('.xterm-screen').clientWidth : null })()`
      )
    await until(overrun, (n) => typeof n === 'number', 10_000)
    expect(overrun()).toBeLessThanOrEqual(1)
    // Puts the vault's path back on screen for the tests after this one.
    ok(dir, 'type', 'pwd\n')
  })

  it('opens another in the note’s folder, as a second tab in front', async () => {
    await open('Projects/Alpha/Plan.md')
    ok(dir, 'run', 'new-terminal-in-note-folder')
    await until(tabs, (list) => list.join() === 'sh,sh 2*', 15_000)
    await until(typingInTerminal, (yes) => yes)
    ok(dir, 'type', 'pwd\n')
    await until(screen, shows('Projects/Alpha'), 15_000)
  })

  it('hides and shows on Ctrl+`, keeping what was printed', async () => {
    ok(dir, 'press', 'Ctrl+`')
    await until(panelShown, (shown) => !shown)
    ok(dir, 'press', 'Ctrl+`')
    await until(panelShown, (shown) => shown)
    await until(screen, shows('Projects/Alpha'))
  })

  it('opens another with Ctrl+Shift+`, as in VS Code, though Shift makes the key type ~', async () => {
    ok(dir, 'press', 'Ctrl+Shift+`')
    await until(tabs, (list) => list.join() === 'sh,sh 2,sh 3*', 15_000)
    ok(dir, 'click', 'css=[aria-label="Close sh 3"]')
    await until(tabs, (list) => list.length === 2, 10_000)
    ok(dir, 'click', 'css=.terminal-panel__tab >> text=sh 2')
    await until(tabs, (list) => list.join() === 'sh,sh 2*', 10_000)
  })

  it('closes a tab with its button, and the other comes to the front', async () => {
    ok(dir, 'click', 'css=[aria-label="Close sh 2"]')
    await until(tabs, (list) => list.join() === 'sh*', 10_000)
    await until(screen, shows(''))
  })

  it('closes the tab of a shell that exits, and the panel with the last one', async () => {
    ok(dir, 'click', `css=${view}`)
    await until(typingInTerminal, (yes) => yes)
    ok(dir, 'type', 'exit\n')
    await until(panelShown, (shown) => !shown, 10_000)
    expect(tabs()).toEqual([])
  })
})
