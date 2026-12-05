/**
 * Past notifications (PROGRESS.md decision 102): a toast that has gone is
 * still in the list behind the bell in the status bar, which shows a dot
 * until the list is looked at.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Note.md': 'Hello\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const toastsShown = (): number => (ok(dir, 'state', 'toasts').toasts as unknown[]).length
const dot = (): boolean => evalIn(`document.querySelector('.status-bar__bell-dot') !== null`)
const listed = (): string[] => evalIn(`[...document.querySelectorAll('.notifications__item')].map((item) => item.innerText.replace(/\\s+/g, ' ').trim())`)
const listOpen = (): boolean => evalIn(`document.querySelector('.notifications') !== null`)

describe('past notifications', () => {
  it('shows a dot on the bell once something has been said', async () => {
    // The status bar, and the bell in it, are there while a note is open.
    ok(dir, 'call', 'openNote', '"Note.md"', '{"keep":true}')
    await until(() => evalIn<boolean>(`document.querySelector('[aria-label="Notifications"]') !== null`), (shown) => shown)
    expect(dot()).toBe(false)
    ok(dir, 'call', 'toast', '"First thing"')
    ok(dir, 'call', 'toast', '"Second thing"', '"error"')
    await until(dot, (shown) => shown)
  })

  it('lists what was said after the toasts have gone, newest first, with the time, and the dot goes', async () => {
    ok(dir, 'call', 'dismissAllToasts')
    await until(toastsShown, (n) => n === 0)
    ok(dir, 'click', 'css=[aria-label="Notifications"]')
    await until(listed, (items) => items.length === 2)
    expect(listed()[0]).toMatch(/^Second thing \d\d:\d\d$/)
    expect(listed()[1]).toMatch(/^First thing \d\d:\d\d$/)
    await until(dot, (shown) => !shown)
  })

  it('closes on Escape, and opens from the palette too', async () => {
    ok(dir, 'press', 'Escape')
    await until(listOpen, (open) => !open)
    ok(dir, 'run', 'show-notifications')
    await until(listOpen, (open) => open)
  })

  it('counts a message said again in a row once, and empties on Clear all', async () => {
    ok(dir, 'call', 'toast', '"Second thing"', '"error"')
    await until(listed, (items) => items[0]?.startsWith('Second thing ×2'))
    expect(listed()).toHaveLength(2)
    ok(dir, 'click', 'css=.notifications >> text=Clear all')
    await until(() => evalIn<string>(`document.querySelector('.notifications')?.innerText ?? ''`), (text) => text.includes('No notifications'))
  })
})
