/**
 * A wikilink to a heading or a block reads `Target › Second section` in the editor, as its card and the export call
 * it (PROGRESS.md decision 597, the third audit's editor 23). The editor showed `Target#Second section` as typed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Target.md': '# Target\n\n## Second section\n\nWords. ^blk1\n',
    'Links.md': '# Links\n\nSee [[Target#Second section]], [[Target#^blk1]] and [[#Links]].\n\nEnd.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const line = (): string =>
  evalIn(`[...document.querySelectorAll('.note[data-focused="true"] .cm-line')]
    .map((row) => row.textContent.replace('⠿', '')).find((text) => text.startsWith('See')) ?? ''`)

describe('a wikilink to part of a note, in the editor (third audit, editor 23)', () => {
  it('reads as the note and the part between ›, and a part of this note by itself', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
    ok(dir, 'run', 'focus-tree')
    const read = await until(line, (text) => text !== '' && !text.includes('[['), 5000).catch(line)
    expect(read).toBe('See Target › Second section, Target › ^blk1 and Links.')
  })

  it('still names the part it goes to, for following it and for its card', () => {
    const targets = evalIn<string[]>(`[...document.querySelectorAll('.note[data-focused="true"] [data-wikilink]')]
      .map((link) => link.getAttribute('data-wikilink'))`)
    expect([...new Set(targets)]).toEqual(['Target#Second section', 'Target#^blk1', '#Links'])
  })
})
