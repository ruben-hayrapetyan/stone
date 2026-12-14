/**
 * Two Notion pages of one name keep their subpages apart (PROGRESS.md decision 562, the third audit's import 12). Two
 * pages "Meeting notes", each with a subpage "Agenda", came in as `Meeting notes.md`, `Meeting notes 2.md` and one
 * folder `Meeting notes/` holding both agendas, the second page's under the first.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'exported')
const MONDAY = 'Meeting notes 0123456789abcdef0123456789abcde1'
const FRIDAY = 'Meeting notes 0123456789abcdef0123456789abcde2'
/** The address a page's link to its subpage "Agenda" has in the export. */
const agenda = (page: string, last: string): string =>
  `${encodeURIComponent(page)}/Agenda%200123456789abcdef0123456789abcde${last}.md`

beforeAll(() => {
  writeVault(exported, {
    [`${MONDAY}.md`]: `# Meeting notes\n\nMonday. [Agenda](${agenda(MONDAY, '3')})\n`,
    [`${MONDAY}/Agenda 0123456789abcdef0123456789abcde3.md`]: '# Agenda\n\nMonday’s agenda.\n',
    [`${FRIDAY}.md`]: `# Meeting notes\n\nFriday. [Agenda](${agenda(FRIDAY, '4')})\n`,
    [`${FRIDAY}/Agenda 0123456789abcdef0123456789abcde4.md`]: '# Agenda\n\nFriday’s agenda.\n'
  })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const read = (...parts: string[]): string => fs.readFileSync(path.join(vault, 'Imported', ...parts), 'utf8')

describe('two Notion pages of one name (third audit, import 12)', () => {
  it('keep each page’s subpages in a folder named as the page was written', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    expect(read('Meeting notes.md')).toContain('Monday.')
    expect(read('Meeting notes', 'Agenda.md')).toContain('Monday’s agenda.')
    expect(read('Meeting notes 2.md')).toContain('Friday.')
    expect(read('Meeting notes 2', 'Agenda.md')).toContain('Friday’s agenda.')
    expect(read('Meeting notes 2.md')).toContain('[[Imported/Meeting notes 2/Agenda|Agenda]]')
  })
})
