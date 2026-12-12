/**
 * A code block closes on its own fence in the editor (PROGRESS.md decision 239). A `~~~py` block holding a
 * ```` ``` ```` line ended at that line: the code after it showed as prose, the closing `~~~` opened a new block that
 * swallowed the rest of the note, and the Run button sat under the wrong line.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = '# Run\n\n~~~py\n```\nprint(1)\n~~~\n\nEnd.\n'

beforeAll(() => {
  writeVault(vault, { 'Run.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Run.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** Each child of the editor's content, as its classes and text. */
const rows = (): Array<{ cls: string; text: string }> =>
  ok(dir, 'eval', `[...document.querySelector('.note[data-focused="true"] .cm-content').children].map((e) => ({ cls: e.className, text: e.textContent }))`).value

describe('a tilde fence holding a backtick line (decision 239)', () => {
  it('is one code block, with its Run button under its own closing fence', async () => {
    ok(dir, 'run', 'focus-note')
    ok(dir, 'select', String(NOTE.length), String(NOTE.length))
    const shown = await until(rows, (found) => found.some((row) => row.cls.includes('cm-run')))
    const line = (text: string) => shown.find((row) => row.text.endsWith(text))!
    expect(line('print(1)').cls).toContain('tok-line-code')
    expect(line('End.').cls).not.toContain('tok-line-code')
    // The closing `~~~` hides its mark while the caret is elsewhere, so the row above Run is known by its class.
    const run = shown.findIndex((row) => row.cls.includes('cm-run'))
    expect(shown[run - 1].cls).toContain('tok-line-code-last')
    expect(shown.filter((row) => row.cls.includes('tok-line-code-first'))).toHaveLength(1)
  })
})
