/**
 * A link between imported notes where a note's name is taken (PROGRESS.md decision 417). An import writes a note
 * under its title, or the title and ` 2` where the folder already holds that name, but planned each link to the
 * title alone. Stone imports every Evernote notebook into `Imported/Evernote`, so a second notebook's links went to
 * the first notebook's notes of the same titles; two Notion pages of one title in one folder had the links to the
 * second lead to the first.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const enex = path.join(dir, 'Second notebook.enex')
const notion = path.join(dir, 'notion')

const note = (title: string, html: string): string =>
  `<note><title>${title}</title><content><![CDATA[<en-note>${html}</en-note>]]></content></note>`

beforeAll(() => {
  const link = '<a href="evernote:///view/1/s1/0a1b/0a1b/">Ideas</a>'
  const notes = note('Plan', `<div>See ${link}.</div>`) + note('Ideas', '<div>The second notebook’s ideas.</div>')
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${notes}</en-export>\n`)
  writeVault(notion, {
    'Page 0123456789abcdef0123456789abcdee.md': '# Page\n\nFirst page.\n',
    'Page 0123456789abcdef0123456789abcdef.md': '# Page\n\nSecond page.\n',
    'Home 0123456789abcdef0123456789abcded.md':
      '# Home\n\n[Page](Page%200123456789abcdef0123456789abcdee.md)\n\n' +
      '[Page](Page%200123456789abcdef0123456789abcdef.md)\n'
  })
  writeVault(vault, { 'Imported/Evernote/Ideas.md': '# Ideas\n\nThe first notebook’s ideas.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** Each `[[path|words]]` link of a note, as the note it leads to holds. */
function ledTo(note: string): string[] {
  return [...note.matchAll(/\[\[([^|\]]+)\|[^\]]*\]\]/g)].map((link) => {
    return fs.readFileSync(path.join(vault, `${link[1]}.md`), 'utf8')
  })
}

describe('a link between imported notes where a note’s name is taken (decision 417)', () => {
  it('leads to the note the import wrote, from a second Evernote notebook', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported/Evernote')")
    const plan = fs.readFileSync(path.join(vault, 'Imported', 'Evernote', 'Plan.md'), 'utf8')
    expect(plan).toContain('[[Imported/Evernote/Ideas 2|Ideas]]')
    expect(ledTo(plan)).toEqual([expect.stringContaining('The second notebook’s ideas.')])
  })

  it('leads to each of two Notion pages of one title', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(notion))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported/Notion')")
    const home = fs.readFileSync(path.join(vault, 'Imported', 'Notion', 'Home.md'), 'utf8')
    expect(ledTo(home)).toEqual([expect.stringContaining('First page.'), expect.stringContaining('Second page.')])
  })
})
