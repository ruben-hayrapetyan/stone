/**
 * A link that reaches no note brings up no card (PROGRESS.md decision 257). The card waited for a note that would
 * never come and said "Loading…" for as long as the pointer stayed, for a note not written yet or a document.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Links.md': 'See [[Nowhere]] and [[Plan]].\n',
    'Plan.md': '# Plan\n\nThe goals.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const card = (): string => ok(dir, 'eval', "document.querySelector('.hovercard')?.innerText ?? ''").value as string
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('the card for a link to a note not written yet (decision 257)', () => {
  it('does not come up, while a link to a note shows its card', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'hover', 'css=.note__title')
    await until(card, (text) => text === '')
    ok(dir, 'hover', 'css=.note[data-focused="true"] [data-wikilink="Nowhere"]')
    await pause(1500)
    expect(card()).toBe('')
    ok(dir, 'hover', 'css=.note[data-focused="true"] [data-wikilink="Plan"]')
    expect(await until(card, (text) => text.includes('The goals.'))).toContain('Plan')
  })
})
