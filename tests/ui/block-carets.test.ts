/**
 * An embedded block keeps a caret that ends its text (PROGRESS.md decision 263). Block ids were found by a rule
 * that needed no space before the `^`, so "E = mc^2" read as a line marked "2", and the embed printed "E = mc".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Math.md': '# Math\n\nE = mc^2\nArea is r^2\n^einstein\n',
    'Uses.md': '# Uses\n\n![[Math^einstein]]\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const embeds = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.note[data-focused="true"] .cm-content .cm-embed')].map((e) => e.textContent)`).value as string[]

describe('an embedded block whose lines end in a power (decision 263)', () => {
  it('shows them as written', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Uses.md'))
    ok(dir, 'run', 'focus-tree')
    const shown = await until(embeds, (found) => found.length === 1 && !found[0].includes('Loading'), 10_000)
    expect(shown[0]).toContain('E = mc^2')
    expect(shown[0]).toContain('Area is r^2')
  })
})
