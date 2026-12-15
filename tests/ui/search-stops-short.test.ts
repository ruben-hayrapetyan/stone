/**
 * The vault search says when it lists only the first notes that match (PROGRESS.md decision 651, the fourth audit's
 * long-sessions 6). It stopped at 200 without a word, and its count read as the total: "47756 matches in 200 notes"
 * where 4,866 notes held the word.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const notes: Record<string, string> = {}
  for (let i = 0; i < 230; i++) notes[`Many/M${i}.md`] = `# M${i}\n\nA lantern on the shelf.\n`
  for (let i = 0; i < 30; i++) notes[`Few/F${i}.md`] = `# F${i}\n\nA candle by the door.\n`
  writeVault(vault, notes)
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const summary = (): string => evalIn<string>(`document.querySelector('.searchview__meta')?.textContent ?? ''`)

function search(query: string): void {
  ok(dir, 'press', 'Escape')
  ok(dir, 'run', 'search')
  ok(dir, 'click', 'css=.searchview input')
  ok(dir, 'press', 'Mod+a')
  ok(dir, 'type', query)
}

describe('a vault search with more matches than it lists (decision 651)', () => {
  it('says only the first notes are listed, and to type more', async () => {
    search('lantern')
    await until(summary, (text) => /matches? in \d+ notes?/.test(text), 15_000)
    expect(summary()).toContain('Only the first 200 notes are listed; type more to narrow them down.')
  })

  it('says nothing of the kind when it lists every note that matches', async () => {
    search('candle')
    await until(summary, (text) => text.includes('30 matches in 30 notes'), 15_000)
    expect(summary()).not.toContain('Only the first')
  })
})
