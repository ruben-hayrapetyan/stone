/**
 * A link to a heading finds it as the index lists it (PROGRESS.md decision 251). Sections were found by the raw
 * heading line, so `[[Plan#Goals]]` said the note had no "Goals" when the heading read "# Goals %%v2%%", and a
 * heading parked in a `%%` comment ended the section above it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '# Plan\n\n## Goals %%v2%%\n\nShip it.\n\n%%\n## Parked\n%%\n\nAnd test it.\n\n## Later\n\nNot yet.\n',
    'Links.md': 'See [[Plan#Goals]].\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const card = (): string => ok(dir, 'eval', "document.querySelector('.hovercard')?.innerText ?? ''").value as string

describe('the card for a link to a heading with an aside (decision 251)', () => {
  it('shows the whole section, past a heading parked in a comment', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'hover', 'css=.note__title')
    await until(card, (text) => text === '')
    ok(dir, 'hover', `css=.note[data-focused="true"] [data-wikilink="Plan#Goals"]`)
    const text = await until(card, (shown) => shown !== '' && !shown.includes('Loading'))
    expect(text).toContain('Ship it.')
    expect(text).toContain('And test it.')
    expect(text).not.toContain('Not yet.')
  })
})
