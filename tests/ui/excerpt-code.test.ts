/**
 * A note's line in the palette reads its code as the note does (PROGRESS.md decision 242). A `%%` inside a code
 * span opened a comment that hid the rest of the note, so the palette showed "Use `", and a `~~~` block printed
 * its code there. It showed the tags Stone writes for underline and raised or lowered text, a rule's stars, and an
 * address's angle brackets (decision 382).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Hiding.md': '# Hiding\n\nUse `%%` to hide a line.\n\n~~~py\nsecret()\n~~~\n\nThen more.\n',
    'Marked.md': '# Marked\n\nH<sub>2</sub>O is <u>water</u>.\n\n* * *\n\nMail <me@example.com>.\n'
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

describe('the palette line of a note with markup the editor hides (decision 382)', () => {
  it('leaves out Stone’s tags, a rule and an address’s brackets', async () => {
    ok(dir, 'press', 'Mod+K')
    const inPalette = (): boolean =>
      ok(dir, 'eval', "document.activeElement?.closest('.palette') !== null").value as boolean
    await until(inPalette, (inside) => inside)
    ok(dir, 'type', 'marked')
    const found = await until(rows, (labels) => labels.some((label) => label.startsWith('Marked')))
    expect(found.find((label) => label.startsWith('Marked'))).toBe('MarkedH2O is water. Mail me@example.com.')
    ok(dir, 'press', 'Escape')
  })
})
