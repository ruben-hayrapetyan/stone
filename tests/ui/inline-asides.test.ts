/**
 * An aside after a code span that holds `%%` is dimmed like any other (PROGRESS.md decision 236). The editor skipped
 * a whole `%%…%%` match whose start was inside code, so in "`a%%` then %%hidden%%" the aside after the code was shown
 * as prose.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = '# Asides\n\nUse `a%%` then %%hidden%% here.\n\nEnd.\n'

beforeAll(() => {
  writeVault(vault, { 'Asides.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Asides.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('an aside after code holding %% (decision 236)', () => {
  it('is dimmed as an aside', async () => {
    ok(dir, 'run', 'focus-note')
    // Off the aside's line, where its `%%` are hidden.
    ok(dir, 'select', String(NOTE.length), String(NOTE.length))
    const asides = await until(
      () => ok(dir, 'eval', `[...document.querySelectorAll('.note[data-focused="true"] .cm-content .tok-comment')].map((e) => e.textContent)`).value as string[],
      (found) => found.length > 0
    )
    expect(asides).toEqual(['hidden'])
  })
})
