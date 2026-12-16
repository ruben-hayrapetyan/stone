/**
 * Dismissing a toast from the keyboard hands the keyboard on: to the next toast's Dismiss, and once none is left, back
 * where it was before it came to the toasts (PROGRESS.md decision 678, the fourth audit's settings-keys 18). Focus fell
 * to the page's body, where the keyboard reaches nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

/** Where the keyboard is: a toast's button by its toast's words, the editor, or the body. */
const focused = (): string =>
  ok(dir, 'eval', `(() => {
    const el = document.activeElement
    const toast = el?.closest('.toast')
    if (toast) return el.getAttribute('aria-label') + ' ' + toast.querySelector('.toast__message').textContent
    if (el?.closest('.cm-content')) return 'editor'
    return el?.tagName ?? ''
  })()`).value as string

beforeAll(async () => {
  writeVault(vault, { 'A.md': '# A\n\nText.\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', '"A.md"')
  await until(() => ok(dir, 'eval', 'Boolean(document.querySelector(".cm-content"))').value as boolean, Boolean)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a toast dismissed from the keyboard (decision 678)', () => {
  it('hands the keyboard to the next toast, then back to the editor', async () => {
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'call', 'toast', '"First problem"', '"error"')
    ok(dir, 'call', 'toast', '"Second problem"', '"error"')
    ok(dir, 'eval', 'document.querySelector(".toast__close").focus()')
    expect(focused()).toBe('Dismiss First problem')
    ok(dir, 'press', 'Enter')
    expect(await until(focused, (where) => where !== 'Dismiss First problem').catch(focused)).toBe(
      'Dismiss Second problem'
    )
    ok(dir, 'press', 'Enter')
    expect(await until(focused, (where) => where !== 'Dismiss Second problem').catch(focused)).toBe('editor')
  })
})
