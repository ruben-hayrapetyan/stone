/**
 * An inline footnote written straight after a word is drawn as one, and one inside code takes no number
 * (PROGRESS.md decision 219). `First^[one]` was drawn as a link reading "one", though the export made it a
 * footnote; only `First ^[one]`, with a space, was a footnote in the editor.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = 'Code `x^[in code]` here.\n\nFirst^[one] and second^[two].\n\nEnd.\n'

beforeAll(() => {
  writeVault(vault, { 'Notes.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Notes.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const shown = (selector: string): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.note[data-focused="true"] .cm-content ${selector}')].map((e) => e.textContent)`)
    .value as string[]

describe('inline footnotes (decision 219)', () => {
  it('draws one written straight after a word, numbered past the one in code', async () => {
    ok(dir, 'run', 'focus-note')
    ok(dir, 'select', String(NOTE.length), String(NOTE.length))
    expect(await until(() => shown('.tok-footnote--inline'), (found) => found.length === 2)).toEqual(['1', '2'])
    expect(shown('.tok-code')).toEqual(['x^[in code]'])
  })
})
