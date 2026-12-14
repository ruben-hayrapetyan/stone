/**
 * A callout's title with bold in it is exported as it reads in the note, without its stars (PROGRESS.md decision
 * 307). The page printed `**The main point**`.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-callout-titles-'))

beforeAll(() => {
  writeVault(vault, {
    'Brief.md': '# Brief\n\n> [!info] The **main** point\n> Ship on Friday.\n',
    'Untitled.md': `${['note', 'faq', 'warning', 'my-tip'].map((kind) => `> [!${kind}]\n> Body.`).join('\n\n')}\n\nEnd.\n`
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('a callout’s title in an exported page (decision 307)', () => {
  it('is bold throughout, with no stars printed', () => {
    const file = path.join(out, 'Brief.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Brief.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    expect(body).toContain('<p><strong>The <strong>main</strong> point</strong></p>')
    expect(body).not.toContain('**')
  })
})

describe('a callout with no title (third audit, editor 10)', () => {
  /** Each callout's first line as it reads, without the block handle and fold marks. */
  const titles = (): string[] =>
    ok(dir, 'eval', `[...document.querySelectorAll('.note[data-focused="true"] .tok-line-callout-first')]
      .map((line) => line.innerText.replace(/[⠿▾\\n]/g, '').trim())`).value as string[]

  it('is titled by its type, as the export and Obsidian title it', async () => {
    ok(dir, 'call', 'openNote', '"Untitled.md"')
    ok(dir, 'run', 'focus-note')
    ok(dir, 'select', '0')
    // The caret on the first line shows its marker, so it is moved to the last.
    ok(dir, 'press', 'Mod+ArrowDown')
    const shown = await until(titles, (list) => list.length === 4 && list[0] !== '', 10_000).catch(titles)
    expect(shown).toEqual(['Note', 'Faq', 'Warning', 'My-tip'])
  }, 60_000)
})
