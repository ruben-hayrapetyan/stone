/**
 * A note whose name ends in a dot and digits is a note (PROGRESS.md decision 229). `![[Release 1.2]]` drew a file
 * chip reading "Release 1.2", as if `.2` were a file's extension, instead of the note itself.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const EMBEDS = '# Embeds\n\n![[Release 1.2]]\n\nEnd.\n'

beforeAll(() => {
  writeVault(vault, { 'Release 1.2.md': '# Release 1.2\n\nShipped the dotted build.\n', 'Embeds.md': EMBEDS })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Embeds.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a note named with a version (decision 229)', () => {
  it('is embedded as the note, not as a file', async () => {
    ok(dir, 'run', 'focus-note')
    // Off the embed's line, where the editor shows its source instead.
    ok(dir, 'select', String(EMBEDS.length), String(EMBEDS.length))
    const embeds = await until(
      () => ok(dir, 'eval', `[...document.querySelectorAll('.note[data-focused="true"] .cm-content .cm-embed')].map((e) => e.className + ' | ' + e.textContent)`).value as string[],
      (found) => found.some((text) => text.includes('Shipped the dotted build.'))
    )
    expect(embeds.some((text) => text.includes('cm-embed--file'))).toBe(false)
  })
})
