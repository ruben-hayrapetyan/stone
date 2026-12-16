/**
 * The tree is one Tab stop, its rows moved through with the arrows, as VS Code's explorer is (PROGRESS.md decision
 * 682, the fourth audit's settings-keys 22, first found as app 22). Each folder's chevron and name were Tab stops of
 * their own, so Shift+Tab from the tree to the search field above it walked 13 stops past six closed folders.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const folders = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta']

/** Where the keyboard is: in the tree, in the search field, or elsewhere. */
const where = (): string =>
  ok(dir, 'eval', `(() => {
    const el = document.activeElement
    if (el?.closest('[role=tree]')) return 'tree'
    if (el?.matches('input') && el.closest('.sidebar')) return 'search'
    return el?.tagName ?? ''
  })()`).value as string

beforeAll(() => {
  writeVault(vault, Object.fromEntries(folders.map((name) => [`${name}/Note.md`, `# ${name}\n`])))
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('the tree and Tab (decision 682)', () => {
  it('is left for the search field with one Shift+Tab, from its last folder', () => {
    ok(dir, 'run', 'focus-tree')
    for (let i = 0; i < folders.length; i++) ok(dir, 'press', 'ArrowDown')
    expect(where()).toBe('tree')
    ok(dir, 'press', 'Shift+Tab')
    expect(where()).toBe('search')
  })

  it('is entered with one Tab from the search field, and left with the next', () => {
    ok(dir, 'press', 'Tab')
    expect(where()).toBe('tree')
    ok(dir, 'press', 'Tab')
    expect(where()).not.toBe('tree')
  })
})
