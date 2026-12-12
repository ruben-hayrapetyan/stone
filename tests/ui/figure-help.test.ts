/**
 * A figure that will not draw offers its grammar under a label that reads right for every fence (PROGRESS.md
 * decision 237). The label was "How a ${fence} block is written", which gave "How a algo block is written".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = '# Broken\n\n```algo\nswap 0 1\n```\n\nEnd.\n'

beforeAll(() => {
  writeVault(vault, { 'Broken.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Broken.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('the help under a broken figure (decision 237)', () => {
  it('names the fence without an article to get wrong', async () => {
    ok(dir, 'run', 'focus-note')
    // Off the fence, where the editor shows the figure rather than its source.
    ok(dir, 'select', String(NOTE.length), String(NOTE.length))
    const help = await until(
      () => ok(dir, 'eval', `document.querySelector('.note[data-focused="true"] .cm-content .viz__help')?.textContent ?? ''`).value as string,
      (text) => text !== ''
    )
    expect(help).toBe('How algo blocks are written')
  })
})
