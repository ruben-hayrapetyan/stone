/**
 * A link written for a note someone picked reaches that note (PROGRESS.md decision 205). The `[[` suggestions
 * and the two "Copy as a link" items wrote the note's heading, or the date a daily note's tab shows, so of two
 * notes headed "Meeting notes" either pick linked to the same one, and a daily note's link reached nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Standup 1.md': '---\nday: monday\n---\n# Meeting notes\n\nMonday.\n',
    'Standup 2.md': '---\nday: tuesday\n---\n# Meeting notes\n\nTuesday.\n',
    'Journal/2026-12-11.md': 'A day.\n',
    'Picker.md': 'One: \n\nTwo: \n'
  })
  ok(dir, 'launch', '--vault', vault)
  // The clipboard is the system's; a copy is caught on its way there instead.
  ok(dir, 'eval', 'navigator.clipboard.writeText = (text) => { window.copiedLink = text; return Promise.resolve() }')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const activeNote = (): string => ok(dir, 'state', 'activeRelPath').activeRelPath as string
const copied = (): string => evalIn<string>('window.copiedLink ?? ""')

/** Type `[[Meeting` at a place in the note and accept the suggestion for one file. */
async function pickMeeting(at: number, file: string): Promise<void> {
  ok(dir, 'run', 'focus-note')
  ok(dir, 'select', String(at), String(at))
  ok(dir, 'type', '[[Meeting')
  await until(() => evalIn<number>("document.querySelectorAll('.cm-tooltip-autocomplete li').length"), (n) => n === 2)
  ok(dir, 'click', `css=.cm-tooltip-autocomplete li >> text=${file}`)
  ok(dir, 'press', 'Escape')
}

/** Follow the link in the note that names a file, and say which note opened. */
async function follow(link: string): Promise<string> {
  ok(dir, 'call', 'openNote', JSON.stringify('Picker.md'))
  ok(dir, 'run', 'focus-tree')
  ok(dir, 'click', `css=.note[data-focused="true"] [data-wikilink="${link}"]`)
  return until(activeNote, (open) => open !== 'Picker.md')
}

describe('a link written for a picked note (decision 205)', () => {
  it('from the [[ suggestions opens the note that was picked', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Picker.md'))
    await pickMeeting('One: '.length, 'Standup 1')
    await pickMeeting(ok(dir, 'doc').content.indexOf('Two: ') + 'Two: '.length, 'Standup 2')
    const [first, second] = [...(ok(dir, 'doc').content as string).matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1])
    expect(first).not.toBe(second)
    expect(await follow(first)).toBe('Standup 1.md')
    expect(await follow(second)).toBe('Standup 2.md')
  })

  it('from a tab’s menu reaches the note, a daily note included', async () => {
    for (const [relPath, link] of [['Journal/2026-12-11.md', '[[2026-12-11]]'], ['Standup 2.md', '[[Standup 2]]']]) {
      ok(dir, 'call', 'openNote', JSON.stringify(relPath))
      ok(dir, 'click', 'css=.tab[aria-selected="true"], .tab[data-active="true"]', '--right')
      ok(dir, 'click', 'css=[role=menuitem] >> text=Copy as a link')
      expect(await until(copied, (text) => text !== '')).toBe(link)
      ok(dir, 'eval', 'window.copiedLink = ""')
    }
  })

  it('from a view’s row reaches the note', async () => {
    const view = { id: 'standups', name: 'Standups', kind: 'table', icon: '', source: 'notes', folder: '', filters: [], sorts: [], groupBy: null, columns: ['title', 'day'] }
    ok(dir, 'call', 'saveView', JSON.stringify(view))
    ok(dir, 'run', 'view-views')
    await until(() => evalIn<number>("document.querySelectorAll('.dbtable tbody tr').length"), (n) => n >= 2)
    ok(dir, 'click', 'css=.dbtable tbody tr >> text=tuesday', '--right')
    ok(dir, 'click', 'css=[role=menuitem] >> text=Copy as a link')
    expect(await until(copied, (text) => text !== '')).toBe('[[Standup 2]]')
  })
})
