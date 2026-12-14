/**
 * An inline footnote written straight after a word is drawn as one, and one inside code takes no number
 * (PROGRESS.md decision 219). `First^[one]` was drawn as a link reading "one", though the export made it a
 * footnote; only `First ^[one]`, with a space, was a footnote in the editor.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = 'Code `x^[in code]` here.\n\nFirst^[one] and second^[two].\n\nEnd.\n'
const FOOTNOTES =
  'A claim[^1] and another[^note]. An inline one^[text] here, and[^1] again.\n\nEnd.\n\n' +
  '[^1]: The first.\n[^note]: The second.\n'

beforeAll(() => {
  writeVault(vault, { 'Notes.md': NOTE, 'Footnotes.md': FOOTNOTES })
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

describe('references and inline footnotes (third audit, editor 13)', () => {
  it('are numbered as one in the order written, a reference written again keeping its number', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Footnotes.md'))
    ok(dir, 'run', 'focus-note')
    ok(dir, 'select', String(FOOTNOTES.indexOf('End.')))
    const marks = (): string[] => shown('sup.tok-footnote')
    expect(await until(marks, (found) => found.length === 4, 15_000).catch(marks)).toEqual(['1', '2', '3', '1'])
  })

  it('go to their definition when clicked', async () => {
    ok(dir, 'click', 'css=.note[data-focused="true"] sup.tok-footnote[data-footnote="note"]')
    const caretLine = (): number => (ok(dir, 'doc').selection as { line: number }).line
    expect(await until(caretLine, (line) => line === 6, 10_000)).toBe(6)
  })
})
