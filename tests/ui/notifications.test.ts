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

describe('the list and the toasts (decision 167)', () => {
  const focusInList = (): boolean => evalIn(`document.activeElement?.closest('.notifications') != null`)
  const toastsDrawn = (): number => evalIn(`[...document.querySelectorAll('.toasts .toast')].filter((t) => t.getClientRects().length > 0).length`)
  const openList = async (): Promise<void> => {
    if (!listOpen()) ok(dir, 'run', 'show-notifications')
    await until(listOpen, (open) => open)
  }

  it('takes the keys when opened from the palette, so typing stays out of the note, and gives them back on Escape', async () => {
    if (listOpen()) ok(dir, 'press', 'Escape')
    await until(listOpen, (open) => !open)
    ok(dir, 'click', 'css=.panes__pane[data-active="true"] .cm-content')
    ok(dir, 'run', 'show-notifications')
    await until(listOpen, (open) => open)
    expect(focusInList()).toBe(true)
    ok(dir, 'type', 'x')
    expect(ok(dir, 'doc').content).toBe('Hello\n')
    ok(dir, 'press', 'Escape')
    await until(listOpen, (open) => !open)
    expect(evalIn<boolean>(`document.activeElement?.closest('.cm-content') != null`)).toBe(true)
  })

  it('hides the toasts while it is open, since they are in it, and shows them again when it closes', async () => {
    ok(dir, 'call', 'dismissAllToasts')
    await openList()
    ok(dir, 'call', 'toast', '"Third thing"', '"error"')
    await until(listed, (items) => items[0]?.startsWith('Third thing'))
    expect(toastsShown()).toBe(1)
    expect(toastsDrawn()).toBe(0)
    ok(dir, 'press', 'Escape')
    await until(toastsDrawn, (n) => n === 1)
  })

  it('takes the toasts on screen with it on Clear all', async () => {
    await openList()
    expect(toastsShown()).toBe(1)
    ok(dir, 'click', 'css=.notifications >> text=Clear all')
    await until(toastsShown, (n) => n === 0)
  })
})

describe('a toast held under the pointer when the list opens (decision 167)', () => {
  it('goes in its time once the list closes, though the pointer never left it', async () => {
    ok(dir, 'call', 'dismissAllToasts')
    if (listOpen()) ok(dir, 'press', 'Escape')
    await until(listOpen, (open) => !open)
    ok(dir, 'call', 'toast', '"Fourth thing"')
    await until(() => evalIn<number>(`document.querySelectorAll('.toasts .toast').length`), (n) => n === 1)
    ok(dir, 'hover', 'css=.toasts .toast')
    ok(dir, 'run', 'show-notifications')
    await until(listOpen, (open) => open)
    // The pointer leaves while the stack is not drawn, so the stack never hears it go.
    ok(dir, 'hover', 'css=.panes__pane[data-active="true"] .cm-content')
    ok(dir, 'press', 'Escape')
    await until(listOpen, (open) => !open)
    await until(toastsShown, (n) => n === 0, 15_000)
  })
})
