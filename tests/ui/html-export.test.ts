/**
 * A note exported as HTML shows the notes it embeds (PROGRESS.md decision 207). The PDF export read them in
 * and the HTML export did not, so an embed came out as a bare link with its `!` left in front. And a note that
 * begins with its title as a heading printed that title twice, once above the note and once as its first line
 * (decision 208). A list with blank lines between its items came out as one list per item (decision 373). Bold
 * holding italics, or written with underscores, came out with its marks (decision 378), and a rule written
 * `* * *` as a list (decision 379). A code block indented under a list item came out after the list (decision 380).
 * A highlight holding a link came out with its `==` around it (decision 391), struck text holding a `~` with its
 * `~~` (decision 392), and italics around a link to a Wikipedia page with its `_` (decision 393).
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-html-export-'))

beforeAll(() => {
  writeVault(vault, {
    'Long.md': '# Long\n\nIntro.\n\n## Part 1\n\nFirst part.\n\n## Part 2\n\nSecond part.\n',
    'Emb.md': 'Top.\n\n![[Long#Part 2]]\n\n![[Long#Part 9]]\n\nEnd.\n',
    'Steps.md': '1. Mix.\n\n2. Bake.\n\n   Wait an hour.\n\n   - and cool\n\n3. Eat.\n',
    'Bold.md': 'A **bold *new* plan** and a __firm__ one.\n',
    'Rules.md': 'Above.\n\n* * *\n\nBetween.\n\n-----\n\nBelow.\n',
    'Install.md': '1. Install:\n\n   ```sh\n   npm i\n   ```\n2. Run.\n',
    'Marked.md': 'Read ==the [[Long]] note== first.\n',
    'Struck.md': 'Done in ~~about ~5 minutes~~ an hour.\n',
    'Wiki.md': 'Read _[Foo](https://en.wikipedia.org/wiki/Foo_bar)_ first.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('a note exported as HTML (decision 207)', () => {
  it('shows the section it embeds, and says when the section is not there', () => {
    const file = path.join(out, 'Emb.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Emb.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    expect(body).toContain('Second part.')
    expect(body).not.toContain('First part.')
    expect(body).toContain('No such section.')
    expect(body).not.toContain('!<span')
  })

  it('prints a note’s title once, when the note begins with it as a heading (decision 208)', () => {
    const file = path.join(out, 'Long.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Long.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    expect(body.match(/>Long<\/h1>/g)).toHaveLength(1)
    expect(body).toContain('Part 1</h2>')
  })

  it('keeps a list with blank lines in it one list, with its items’ paragraphs and lists (decision 373)', () => {
    const file = path.join(out, 'Steps.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Steps.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1].replace(/\n/g, '')
    expect(body).toContain(
      '<ol start="1"><li>Mix.</li><li>Bake.<p>Wait an hour.</p><ul><li>and cool</li></ul></li><li>Eat.</li></ol>'
    )
  })

  it('shows bold that holds italics, and bold written with underscores (decision 378)', () => {
    const file = path.join(out, 'Bold.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Bold.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    expect(body).toContain('A <strong>bold <em>new</em> plan</strong> and a <strong>firm</strong> one.')
  })

  it('draws a rule written with spaces between its marks, or more than three (decision 379)', () => {
    const file = path.join(out, 'Rules.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Rules.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1].replace(/\n/g, '')
    expect(body).toContain('<p>Above.</p><hr /><p>Between.</p><hr /><p>Below.</p>')
  })

  it('keeps a code block indented under a list item in the item (decision 380)', () => {
    const file = path.join(out, 'Install.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Install.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1].replace(/\n/g, '')
    expect(body).toContain('<li>Install:<pre class="md-code" data-lang="sh"><code>npm i</code></pre></li><li>Run.</li>')
  })

  it('highlights words that hold a link (decision 391)', () => {
    const file = path.join(out, 'Marked.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Marked.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    expect(body).toMatch(/Read <mark>the <(?:a|span)\b[^>]*>Long<\/(?:a|span)> note<\/mark> first\./)
  })

  it('strikes words that hold a tilde (decision 392)', () => {
    const file = path.join(out, 'Struck.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Struck.md')").value).toBe(file)
    expect(fs.readFileSync(file, 'utf8')).toContain('Done in <del>about ~5 minutes</del> an hour.')
  })

  it('draws italics around a link whose address holds underscores (decision 393)', () => {
    const file = path.join(out, 'Wiki.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Wiki.md')").value).toBe(file)
    expect(fs.readFileSync(file, 'utf8')).toContain(
      'Read <em><a href="https://en.wikipedia.org/wiki/Foo_bar">Foo</a></em> first.'
    )
  })
})
