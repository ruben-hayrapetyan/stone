/**
 * A Mermaid diagram that will not draw says why, shows its source and offers the manual, as a broken program figure
 * does (PROGRESS.md decision 684, the fourth audit's figures-outputs 15). Its box showed the first line of Mermaid's
 * message, "Parse error on line 3:", which ends at its colon: what was expected, the source and the way to the manual
 * were left out.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const NOTE = '# Broken\n\n```mermaid\ngraph TD\n  A[Start] --> B[End]\n  C -->\n```\n\nEnd.\n'
const BOX = '.note[data-focused="true"] .cm-content .cm-embed--mermaid'

const boxText = (part: string): string =>
  ok(dir, 'eval', `document.querySelector('${BOX} ${part}')?.textContent ?? ''`).value as string

beforeAll(() => {
  writeVault(vault, { 'Broken.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Broken.md'))
  ok(dir, 'run', 'focus-note')
  ok(dir, 'select', String(NOTE.length), String(NOTE.length))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a Mermaid diagram that will not draw (decision 684)', () => {
  it('says where and why, with the place in the line marked', async () => {
    const said = await until(() => boxText('.cm-embed__trouble'), (text) => text !== '', 20_000).catch(() =>
      boxText('')
    )
    expect(said).toMatch(/^Parse error on line \d+:/)
    expect(said).toMatch(/C -->\s*\n-*\^/)
    expect(said).toMatch(/Expecting .+, got '/)
  })

  it('shows its source', () => {
    expect(boxText('.viz__source')).toBe('```mermaid\ngraph TD\n  A[Start] --> B[End]\n  C -->\n```')
  })

  it('opens the manual where Mermaid is explained', async () => {
    expect(boxText('.viz__help')).toBe('How mermaid blocks are written')
    ok(dir, 'click', `css=${BOX} .viz__help`)
    expect((ok(dir, 'state', 'docsTopic') as { docsTopic: string }).docsTopic).toBe('writing')
    const shown = '[...document.querySelectorAll("h2, h3")].some((h) => h.textContent === "Diagrams and drawings")'
    await until(() => ok(dir, 'eval', shown).value as boolean, Boolean)
  })
})
