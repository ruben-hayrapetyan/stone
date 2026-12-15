/**
 * Back and Forward pass over a note moved to the trash (PROGRESS.md decision 621, the fourth audit's tabs-windows 3).
 * Back onto one showed its tab's name over an empty split, with no header, no way back and the keys on the tab; ⌘⇧T
 * already passed over a trashed note's closed tab.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Trail/First.md': '# First\n\nWhere the trail starts.\n',
    'Trail/Short.md': '# Short\n\nTo be trashed.\n',
    'Trail/Home.md': '# Home\n\nWhere it ends.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const front = (): string | null => ok(dir, 'state').activeRelPath
const shown = (): string =>
  ok(dir, 'eval', "document.querySelector('.panes__pane[data-active=\"true\"] .cm-content')?.innerText ?? ''").value

describe('Back and Forward past a note moved to the trash (decision 621)', () => {
  it('go to the places either side of it', async () => {
    // As links followed in one tab do: its history is First, Short, Home.
    const trail = [
      ['Trail/First.md', { keep: true }],
      ['Trail/Short.md', { inPlace: true }],
      ['Trail/Home.md', { inPlace: true }]
    ] as const
    for (const [note, opts] of trail) {
      ok(dir, 'call', 'openNote', JSON.stringify(note), JSON.stringify(opts))
      await until(front, (open) => open === note)
    }
    ok(dir, 'call', 'deleteNote', '"Trail/Short.md"', 'true')
    const listed = (): boolean =>
      ok(dir, 'state', 'notes').notes.some((n: { relPath: string }) => n.relPath === 'Trail/Short.md')
    await until(listed, (still) => !still)
    ok(dir, 'run', 'back')
    await until(front, (open) => open === 'Trail/First.md', 5000)
    await until(shown, (text) => text.includes('Where the trail starts.'), 5000)
    ok(dir, 'run', 'forward')
    await until(front, (open) => open === 'Trail/Home.md', 5000)
    expect(front()).toBe('Trail/Home.md')
  })
})
