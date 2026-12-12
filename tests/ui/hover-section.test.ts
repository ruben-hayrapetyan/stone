/**
 * The card for a link to a heading shows that section (PROGRESS.md decision 206). It showed the top of the note
 * whatever the link named, though the backlog has long promised the section.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Long.md': '# Long\n\nIntro.\n\n## Part 1\n\nFirst part.\n\n## Part 2\n\nSecond part.\n',
    'Links.md': 'See [[Long#Part 2]] and [[Long#Part 9]].\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const card = (): string => ok(dir, 'eval', "document.querySelector('.hovercard')?.innerText ?? ''").value as string

async function hover(link: string): Promise<string> {
  ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
  ok(dir, 'run', 'focus-tree')
  ok(dir, 'hover', 'css=.note__title')
  await until(card, (text) => text === '')
  ok(dir, 'hover', `css=.note[data-focused="true"] [data-wikilink="${link}"]`)
  return until(card, (text) => text !== '' && !text.includes('Loading'))
}

describe('the card for a link to a heading (decision 206)', () => {
  it('shows that section under the note and heading', async () => {
    const text = await hover('Long#Part 2')
    expect(text).toContain('Long › Part 2')
    expect(text).toContain('Second part.')
    expect(text).not.toContain('First part.')
  })

  it('says so when the note has no such heading', async () => {
    const text = await hover('Long#Part 9')
    expect(text).toContain('That note has no "Part 9".')
    expect(text).not.toContain('Intro.')
  })
})
