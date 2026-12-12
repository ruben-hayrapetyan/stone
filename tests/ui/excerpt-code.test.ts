/**
 * A note's line in the palette reads its code as the note does (PROGRESS.md decision 242). A `%%` inside a code
 * span opened a comment that hid the rest of the note, so the palette showed "Use `", and a `~~~` block printed
 * its code there.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Hiding.md': '# Hiding\n\nUse `%%` to hide a line.\n\n~~~py\nsecret()\n~~~\n\nThen more.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const rows = (): string[] =>
  ok(dir, 'eval', "[...document.querySelectorAll('.palette__row .palette__label')].map((r) => r.textContent)").value as string[]

describe('the palette line of a note with code (decision 242)', () => {
  it('keeps the code span and leaves out the code block', async () => {
    ok(dir, 'press', 'Mod+K')
    await until(() => ok(dir, 'eval', "document.activeElement?.closest('.palette') !== null").value as boolean, (inside) => inside)
    ok(dir, 'type', 'hiding')
    const found = await until(rows, (labels) => labels.some((label) => label.startsWith('Hiding')))
    expect(found.find((label) => label.startsWith('Hiding'))).toBe('HidingUse %% to hide a line. Then more.')
    ok(dir, 'press', 'Escape')
  })
})
