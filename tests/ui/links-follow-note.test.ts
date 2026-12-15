/**
 * The Links panel shows the linked mentions of the note in front as soon as it is opened, and looks for unlinked ones
 * in what the window already holds (PROGRESS.md decision 652, the fourth audit's long-sessions 8). Opening a note
 * waited for the unlinked mentions, read from disk note by note, before showing either list: in a 5,000-note vault the
 * panel kept the last note's "22 linked mentions" for 0.65 s.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const notes: Record<string, string> = { 'Lighthouse.md': '# Lighthouse\n', 'Harbour.md': '# Harbour\n' }
  for (let i = 0; i < 5; i++) notes[`Refs/ToLight${i}.md`] = `See [[Lighthouse]].\n`
  for (let i = 0; i < 2; i++) notes[`Refs/ToHarbour${i}.md`] = `See [[Harbour]].\n`
  for (let i = 0; i < 5000; i++) notes[`Filler/F${i}.md`] = `# F${i}\n\nNothing of note on this page, just words.\n`
  writeVault(vault, notes)
  ok(dir, 'launch', '--vault', vault)
}, 180_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** The panel's section headings, as one line. */
const HEADINGS = `[...document.querySelectorAll('.panel__section')].map((s) => s.textContent).join(' | ')`
const panel = (): string => evalIn<string>(HEADINGS)

describe('the Links panel, as notes are opened (decision 652)', () => {
  it('shows the linked mentions of the note just opened, not the last one’s, while unlinked ones are looked for', async () => {
    ok(dir, 'call', 'openNote', '"Lighthouse.md"')
    ok(dir, 'run', 'show-links')
    await until(panel, (text) => text.includes('5 linked mentions'), 15_000)

    const soon = evalIn<string>(`(async () => {
      void window.__stoneControl.invoke('call', ['openNote', ['Harbour.md']])
      await new Promise((r) => setTimeout(r, 120))
      return ${HEADINGS}
    })()`)
    expect(soon).not.toContain('5 linked mentions')
    expect(soon).toContain('2 linked mentions')
  })
})
