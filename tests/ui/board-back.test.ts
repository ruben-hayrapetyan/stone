/**
 * Back returns from a board, and Go to file's split and tab keys on a board say where it opens (PROGRESS.md decision
 * 640, the fourth audit's tabs-windows 10; the user chose on 2026-12-15 to keep boards a view of their own). A board
 * opened from a link turned the window into the canvas view and ⌃- or ⌘[ did nothing there, or stepped the hidden
 * note's history; ⇧↵ and ⌘↵ on a board in Go to file did what ↵ does without a word.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const EMPTY = '{"nodes":[],"edges":[]}'

beforeAll(() => {
  writeVault(vault, {
    'Home.md': '# Home\n\nSee [[Main.canvas]].\n',
    'Other.md': '# Other\n',
    'Main.canvas': EMPTY
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const view = (): string => ok(dir, 'state', 'view').view as string
const active = (): string => ok(dir, 'state', 'activeRelPath').activeRelPath as string
const toasts = (): string[] => (ok(dir, 'state', 'toasts').toasts as { message: string }[]).map((t) => t.message)
const BACK = process.platform === 'darwin' ? 'Ctrl+-' : 'Alt+ArrowLeft'

/** Home open in its tab after Other, so the tab has a step back that Back must not take from a board. */
async function homeAfterOther(): Promise<void> {
  ok(dir, 'run', 'view-notes')
  ok(dir, 'call', 'openNote', JSON.stringify('Other.md'), '{"keep":true}')
  await until(active, (now) => now === 'Other.md')
  ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"keep":true}')
  await until(active, (now) => now === 'Home.md')
}

describe('Back from a board (decision 640)', () => {
  it('returns to the note a link to the board was followed from', async () => {
    await homeAfterOther()
    ok(dir, 'call', 'openTarget', JSON.stringify('Main.canvas'))
    await until(view, (now) => now === 'canvas', 5000)
    ok(dir, 'press', BACK)
    await until(view, (now) => now === 'notes', 3000)
    expect(active()).toBe('Home.md')
  })

  it('answers ⌘[ too', async () => {
    await homeAfterOther()
    ok(dir, 'call', 'openTarget', JSON.stringify('Main.canvas'))
    await until(view, (now) => now === 'canvas', 5000)
    ok(dir, 'press', 'Mod+[')
    await until(view, (now) => now === 'notes', 3000)
    expect(active()).toBe('Home.md')
  })

  it('returns to the view the boards were opened from', async () => {
    ok(dir, 'run', 'view-views')
    await until(view, (now) => now === 'views')
    ok(dir, 'run', 'view-canvas')
    await until(view, (now) => now === 'canvas')
    ok(dir, 'run', 'back')
    await until(view, (now) => now === 'views', 3000)
  })
})

describe('a board in Go to file (decision 640)', () => {
  async function pickMain(key: string): Promise<void> {
    ok(dir, 'run', 'view-notes')
    ok(dir, 'press', 'Mod+p')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('[aria-label=\"Go to file\"] input'))"), Boolean)
    ok(dir, 'type', 'main.canvas')
    await until(
      () => evalIn<string>("document.querySelector('.palette__row[data-active=\"true\"]')?.innerText ?? ''"),
      (text) => text.includes('Main.canvas'),
      5000
    )
    ok(dir, 'press', key)
  }

  it('says a board opens in the boards view when asked for a split', async () => {
    await pickMain('Shift+Enter')
    await until(view, (now) => now === 'canvas', 5000)
    expect(await until(toasts, (list) => list.some((m) => m.includes('boards view')), 3000)).toContain(
      'A board opens in the boards view, not in a split.'
    )
    expect((ok(dir, 'state', 'panes').panes as unknown[]).length).toBe(1)
  })

  it('says so when asked for a new tab', async () => {
    await pickMain('Mod+Enter')
    await until(view, (now) => now === 'canvas', 5000)
    expect(await until(toasts, (list) => list.includes('A board opens in the boards view, not in a new tab.'), 3000))
      .toContain('A board opens in the boards view, not in a new tab.')
  })
})
