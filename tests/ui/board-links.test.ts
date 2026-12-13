/**
 * A link to a canvas opens the board, and Go to file lists boards (PROGRESS.md decision 485). `[[Plan.canvas]]` only
 * said "is a canvas, not a note: open it from the canvas view" (decision 323), a markdown link to one said Stone does
 * not open that kind of file, and Go to file found no board.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const EMPTY = '{"nodes":[],"edges":[]}'

beforeAll(() => {
  writeVault(vault, {
    'Reading.md': '# Reading\n\nSee [[Plan.canvas]], [the map](Work/Map.canvas) and [[Gone.canvas]].\n',
    'Alpha.canvas': EMPTY,
    'Boards/Plan.canvas': EMPTY,
    'Work/Map.canvas': EMPTY
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const shown = (): { view: string; board: string | null } => ({
  view: ok(dir, 'state', 'view').view as string,
  board: evalIn<string | null>("document.querySelector('.canvasview__head select')?.value ?? null")
})
const toasts = (): string[] => (ok(dir, 'state', 'toasts').toasts as { message: string }[]).map((t) => t.message)

async function openReading(): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify('Reading.md'))
  await until(() => ok(dir, 'state', 'view').view as string, (view) => view !== 'canvas')
  await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath as string, (active) => active === 'Reading.md')
}

describe('a link to a canvas (decision 485)', () => {
  it('opens the board a wikilink names, found by its name', async () => {
    await openReading()
    ok(dir, 'call', 'openTarget', JSON.stringify('Plan.canvas'))
    const now = await until(shown, (s) => s.view === 'canvas' && s.board === 'Boards/Plan.canvas', 5000)
    expect(now).toEqual({ view: 'canvas', board: 'Boards/Plan.canvas' })
  })

  it('opens the board a markdown link names', async () => {
    await openReading()
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'click', 'css=.note[data-focused="true"] [data-href="Work/Map.canvas"]')
    const now = await until(shown, (s) => s.view === 'canvas' && s.board === 'Work/Map.canvas', 5000)
    expect(now).toEqual({ view: 'canvas', board: 'Work/Map.canvas' })
  })

  it('says when no board has the name, and makes no note of it', async () => {
    await openReading()
    ok(dir, 'call', 'openTarget', JSON.stringify('Gone.canvas'))
    expect(await until(toasts, (list) => list.includes('No board named "Gone.canvas".'), 5000)).toContain(
      'No board named "Gone.canvas".'
    )
    expect(fs.existsSync(path.join(vault, 'Gone.canvas.md'))).toBe(false)
  })
})

describe('Go to file (decision 485)', () => {
  it('lists a board, and opens it in the canvas view', async () => {
    ok(dir, 'press', 'Mod+p')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('[aria-label=\"Go to file\"] input'))"), (o) => o)
    ok(dir, 'type', 'plan.canvas')
    const row = await until(
      () => evalIn<string>("document.querySelector('.palette__row[data-active=\"true\"]')?.innerText ?? ''"),
      (text) => text.includes('Plan.canvas'),
      5000
    )
    expect(row).toContain('Boards')
    ok(dir, 'press', 'Enter')
    const now = await until(shown, (s) => s.view === 'canvas' && s.board === 'Boards/Plan.canvas', 5000)
    expect(now).toEqual({ view: 'canvas', board: 'Boards/Plan.canvas' })
  })
})
