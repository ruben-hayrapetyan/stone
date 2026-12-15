/**
 * A note exported as HTML carries its figures drawn, as its PDF does (PROGRESS.md decision 662, the fourth audit's
 * figures-outputs 5). Each chart, Mermaid diagram and drawing was its source in a `<pre>`: the page had no `<svg>`.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-export-figures-'))
const fence = (language: string, body: string): string => `\`\`\`${language}\n${body}\n\`\`\`\n\n`

beforeAll(() => {
  writeVault(vault, {
    'Figures.md':
      '# Figures\n\n' +
      fence('chart', 'x: 1..5\nn^2') +
      fence('mermaid', 'flowchart TD\n  Start --> Finish') +
      fence('svg', '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="teal"/></svg>') +
      'The end.\n',
    'Plain.md': '# Plain\n\nNo figures here.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

const exported = (note: string): string => {
  const file = path.join(out, note.replace(/\.md$/, '.html'))
  ok(dir, 'dialogs', '--answer', JSON.stringify(file))
  expect(ok(dir, 'eval', `window.stone.exporter.html(${JSON.stringify(note)})`).value).toBe(file)
  return fs.readFileSync(file, 'utf8')
}

describe('a note exported as HTML with figures (decision 662)', () => {
  it('draws its chart, Mermaid diagram and drawing, and leaves none as source', () => {
    const html = exported('Figures.md')
    expect(html).toMatch(/<figure class="md-viz[^"]*md-viz--drawn"[^>]*>[\s\S]*?<svg/)
    expect(html).toMatch(/<figure class="md-mermaid[^"]*md-mermaid--drawn"[^>]*>[\s\S]*?<svg/)
    expect(html).toMatch(/<figure class="md-svg[^"]*md-svg--drawn"[^>]*>[\s\S]*?<svg/)
    expect(html).not.toMatch(/<figure class="md-[a-z]+[^"]*"[^>]*><pre>/)
    expect(html).not.toContain('flowchart TD')
    expect(html).toContain('The end.')
  })

  it('carries the styles its program figure is drawn with, the theme’s colours written out', () => {
    const html = exported('Figures.md')
    expect(html).toContain('.viz__stage')
    expect(html).toMatch(/--accent:\s*[^;]+;/)
  })

  it('carries no figure styles for a note with no figures', () => {
    const html = exported('Plain.md')
    expect(html).toContain('No figures here.')
    expect(html).not.toContain('.viz__stage')
  })
})
