/**
 * Shift+F10 opens the right-click menu of what has focus (PROGRESS.md decision 594, the third audit's files-search
 * 18). No key opened one: the branch item's menu (decision 517) was mouse-only, and so was a tree row's; VS Code opens
 * the context menu with Shift+F10 everywhere.
 */
import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid'
}
const git = (...args: string[]): string => execFileSync('git', args, { cwd: vault, env: GIT_ENV, encoding: 'utf8' })

beforeAll(() => {
  writeVault(vault, { 'Plan.md': '# Plan\n' })
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const menuItems = (): string[] =>
  evalIn(`[...document.querySelectorAll('.ctx [role="menuitem"]')].map((item) => item.textContent.trim())`)
const focusedPath = (): string => evalIn(`document.activeElement?.getAttribute('data-path') ?? ''`)

describe('Shift+F10 (third audit, files-search 18)', () => {
  it('opens the focused tree row’s right-click menu beside it, and Escape gives the row back focus', async () => {
    ok(dir, 'run', 'focus-tree')
    const row = await until(focusedPath, (path) => path !== '', 5000)
    ok(dir, 'press', 'Shift+F10')
    const items = await until(menuItems, (list) => list.length > 0, 5000).catch(menuItems)
    expect(items.length).toBeGreaterThan(0)
    const near = evalIn<boolean>(`(() => {
      const row = document.querySelector('.sidebar [data-path="${row}"]').getBoundingClientRect()
      const menu = document.querySelector('.ctx').getBoundingClientRect()
      return Math.abs(menu.top - row.bottom) < 4 && menu.left >= row.left && menu.left < row.right
    })()`)
    expect(near).toBe(true)
    ok(dir, 'press', 'Escape')
    await until(menuItems, (list) => list.length === 0, 5000)
    expect(focusedPath()).toBe(row)

    ok(dir, 'click', `css=.sidebar [data-path="${row}"]`, '--right')
    expect(await until(menuItems, (list) => list.length > 0, 5000)).toEqual(items)
    ok(dir, 'press', 'Escape')
  })

  it('opens the branch item’s menu', async () => {
    ok(dir, 'dialogs', '--answer', '0')
    ok(dir, 'run', 'allow-git')
    const branch = (): string => evalIn(`document.querySelector('.status-bar__git')?.innerText.trim() ?? ''`)
    await until(branch, (text) => text === 'main', 15_000)
    ok(dir, 'eval', `document.querySelector('.status-bar__git').focus()`)
    ok(dir, 'press', 'Shift+F10')
    const items = await until(menuItems, (list) => list.length > 0, 5000).catch(menuItems)
    expect(items.some((item) => /Stop showing Git/.test(item))).toBe(true)
    ok(dir, 'press', 'Escape')
  })
})
