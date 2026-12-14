/**
 * A markdown link to a note shows the note's card on hover, as a wikilink does (PROGRESS.md decision 596, the third
 * audit's editor 21). `[the target](Target.md)` and `[sec](Target.md#second-section)` showed nothing, though clicking
 * and Problems treat both kinds of link alike (decisions 194, 488).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Target.md': '# Target\n\nThe opening words.\n\n## Second section\n\nWords of the second section.\n',
    'Links.md':
      '# Links\n\nSee [the target](Target.md) here.\n\nAnd [sec](Target.md#second-section) there.\n\n' +
      'Or [a file](notes.txt) and [the web](https://example.invalid).\n',
    'notes.txt': 'plain\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const card = (): string => ok(dir, 'eval', "document.querySelector('.hovercard')?.innerText ?? ''").value as string

/** Moves the pointer off every link, so the next card is the next link's. */
const away = async (): Promise<void> => {
  ok(dir, 'hover', 'css=.note__title')
  await until(card, (text) => text === '')
}

const link = (href: string): string => `css=.note[data-focused="true"] [data-href="${href}"]`

describe('hovering a markdown link to a note (third audit, editor 21)', () => {
  it('shows the note’s card', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
    ok(dir, 'run', 'focus-tree')
    await away()
    ok(dir, 'hover', link('Target.md'))
    expect(await until(card, (text) => text.includes('opening words'), 5000).catch(card)).toContain('Target')
  })

  it('shows the section’s card for a link to a heading', async () => {
    await away()
    ok(dir, 'hover', link('Target.md#second-section'))
    const shown = await until(card, (text) => text.includes('second section'), 5000).catch(card)
    expect(shown).toContain('Words of the second section.')
  })

  it('shows no card for a link to a file that is no note', async () => {
    await away()
    ok(dir, 'hover', link('notes.txt'))
    await new Promise((resolve) => setTimeout(resolve, 800))
    expect(card()).toBe('')
  })
})
