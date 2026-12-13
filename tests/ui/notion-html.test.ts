/**
 * A page of Notion's HTML export, taken in by the Notion import. Notion draws a to-do's box as an empty `<div>`, so
 * each to-do came in as a plain list item, and whether it was done was lost (PROGRESS.md decision 395); a callout
 * came in as its icon and a paragraph, the box lost (decision 396); a link to another page of the export still
 * named its `.html` file, which the vault does not hold (decision 397); a callout of another shape swallowed
 * the page up to the next callout's end (decision 405); a multi-select's values ran together as one word
 * (decision 410); and code given no language came in as code in a language called "Plain" (decision 416).
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'export')

const todo = (state: 'on' | 'off', text: string): string =>
  `<ul class="to-do-list"><li><div class="checkbox checkbox-${state}"></div> ` +
  `<span class="to-do-children-${state === 'on' ? 'checked' : 'unchecked'}">${text}</span></li></ul>`

beforeAll(() => {
  const page =
    '<html><head><title>Trip</title><style>body { margin: 0 }</style></head><body><article class="page">' +
    `<header><h1 class="page-title">Trip</h1></header><div class="page-body">${todo('on', 'Book')}` +
    `${todo('off', 'Pack')}<p>See <a href="Kit%200123456789abcdef0123456789abcdee.html">Kit</a>.</p></div>` +
    '</article></body></html>'
  const callout =
    '<figure class="callout" style="display:flex"><div style="font-size:1.5em"><span class="icon">💡</span></div>' +
    '<div style="width:100%"><p>Pack light.</p></div></figure>'
  const wordsAlone = '<figure class="callout"><div style="width:100%"><p>Alone.</p></div></figure>'
  const tag = (name: string): string => `<span class="selected-value select-value-color-red">${name}</span>`
  const properties =
    '<table class="properties"><tbody><tr class="property-row property-row-multi_select"><th>Tags</th>' +
    `<td>${tag('Urgent')}${tag('Work')}</td></tr></tbody></table>`
  writeVault(exported, {
    'Trip 0123456789abcdef0123456789abcdef.html': page,
    'Kit 0123456789abcdef0123456789abcdee.html': `<html><body><p>Before.</p>${callout}<p>After.</p></body></html>`,
    'Mixed 0123456789abcdef0123456789abcded.html': `<html><body>${wordsAlone}<p>Between.</p>${callout}</body></html>`,
    'Tagged 0123456789abcdef0123456789abcdec.html': `<html><body>${properties}<p>Body.</p></body></html>`,
    'Code 0123456789abcdef0123456789abcdeb.html':
      '<html><body><pre class="code"><code class="language-Plain Text">plain words</code></pre>' +
      '<pre class="code"><code class="language-Python">x = 1</code></pre></body></html>'
  })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a to-do in Notion’s HTML export (decision 395)', () => {
  it('comes in as a task, the ticked ones done', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Trip.md'), 'utf8')
    expect(note).toContain('- [x] Book\n\n- [ ] Pack')
    const counts = (): { taskCount: number; doneCount: number } | null =>
      ok(dir, 'eval', "window.stone.notes.get('Imported/Trip.md')").value as never
    expect(await until(counts, (found) => found !== null, 15_000)).toMatchObject({ taskCount: 2, doneCount: 1 })
  })
})

describe('a link between pages of Notion’s HTML export (decision 397)', () => {
  it('leads to where the page went', () => {
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Trip.md'), 'utf8')
    expect(note).toContain('See [[Imported/Kit|Kit]].')
  })
})

describe('a callout of another shape in Notion’s HTML export (decision 405)', () => {
  it('stays within its figure, so what follows it stays as it was', () => {
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Mixed.md'), 'utf8')
    expect(note).toContain('> [!note]\n> Alone.\n\nBetween.\n\n> [!note]\n> 💡 Pack light.')
  })
})

describe('a multi-select’s values in Notion’s HTML export (decision 410)', () => {
  it('come in apart', () => {
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Tagged.md'), 'utf8')
    // In the frontmatter since decision 500, which reads the properties table as the markdown export's lines.
    expect(note).toContain('tags: [Urgent, Work]')
  })
})

describe('code given no language in Notion’s HTML export (decision 416)', () => {
  it('comes in with none, and code given one keeps it', () => {
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Code.md'), 'utf8')
    expect(note).toContain('```\nplain words\n```\n\n```Python\nx = 1\n```')
  })
})

describe('a callout in Notion’s HTML export (decision 396)', () => {
  it('comes in as a callout, as from Notion’s markdown', () => {
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Kit.md'), 'utf8')
    expect(note).toContain('Before.\n\n> [!note]\n> 💡 Pack light.\n\nAfter.')
  })
})
