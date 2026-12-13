/**
 * A markdown picture's path without a leading slash is read from its note's folder, then from the vault's root
 * (PROGRESS.md decision 484). `![](../Images/up.png)` in `Notes/Sub/Trip.md` was read from the root, where the address
 * dropped its `..` and found no `Images/up.png`, and `![](img/beside.png)` was looked for at the root, not beside the
 * note.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
/** A one-pixel PNG. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)

beforeAll(() => {
  writeVault(vault, {
    'Notes/Sub/Trip.md': [
      '# Trip',
      '![up](../Images/up.png)',
      '![beside](img/beside.png)',
      '![root](Attachments/root.png)'
    ].join('\n\n')
  })
  for (const file of ['Notes/Images/up.png', 'Notes/Sub/img/beside.png', 'Attachments/root.png']) {
    fs.mkdirSync(path.dirname(path.join(vault, file)), { recursive: true })
    fs.writeFileSync(path.join(vault, file), PIXEL)
  }
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const drawn = (): Record<string, boolean> =>
  ok(dir, 'eval', `Object.fromEntries([...document.querySelectorAll('.note .cm-content img')]
    .map((img) => [img.alt, img.complete && img.naturalWidth > 0]))`).value as Record<string, boolean>

describe('markdown pictures in a note in a folder (decision 484)', () => {
  it('are found from the note’s folder, and from the vault’s root when not there', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Notes/Sub/Trip.md'))
    const shown = await until(drawn, (all) => Object.keys(all).length === 3 && Object.values(all).every(Boolean), 8000)
    expect(shown).toEqual({ up: true, beside: true, root: true })
  })
})
