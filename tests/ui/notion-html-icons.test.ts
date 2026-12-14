/**
 * A page from Notion's HTML export comes in without its icons, and with its toggle headings as headings (PROGRESS.md
 * decision 603, the third audit's import-clip 27). Home's icon 🏠 was a paragraph above `# Home`, a link to a page
 * read `📄Fix bug`, and a toggle heading came in as a plain paragraph.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'exported')
const hash = (n: number): string => String(n).repeat(32)

beforeAll(() => {
  const header =
    '<header><div class="page-header-icon undefined"><span class="icon">🏠</span></div>' +
    '<h1 class="page-title">Home</h1></header>'
  const body =
    '<div class="page-body"><p>Start here.</p>' +
    `<figure class="link-to-page"><a href="Fix%20bug%20${hash(1)}.html">` +
    '<span class="icon">📄</span>Fix bug</a></figure>' +
    '<details open=""><summary style="font-weight:600;font-size:1.5em;line-height:1.3;margin:0">' +
    'Toggle heading</summary>' +
    '<div class="indented"><p>Inside the toggle.</p></div></details></div>'
  writeVault(exported, {
    [`Home ${hash(2)}.html`]: `<html><body><article class="page sans">${header}${body}</article></body></html>`,
    [`Fix bug ${hash(1)}.html`]: '<html><body><article class="page sans"><p>The bug.</p></article></body></html>'
  })
  writeVault(vault, { 'Welcome.md': '# Welcome\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a Notion HTML page’s icons and toggle headings (third audit, import-clip 27)', () => {
  it('come in as the markdown export has them: no icons, and the toggle heading a heading', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Home.md'), 'utf8')
    expect(note).not.toMatch(/🏠|📄/)
    expect(note.startsWith('# Home\n')).toBe(true)
    expect(note).toContain('[[Imported/Fix bug|Fix bug]]')
    expect(note).toContain('## Toggle heading\n\nInside the toggle.')
  })
})
