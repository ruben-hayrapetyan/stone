/**
 * A ```toc block lists the headings the Outline lists, named as the page shows them (PROGRESS.md decision 555, the
 * third audit's editor 17). It listed headings parked in a `%%` aside or an HTML comment, and named
 * `## snake_case_name` "snakecasename" and ``## Use `a*b` `` "Use ab".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const TOC3 = [
  '```toc', '```', '', '## snake_case_name', '',
  '%%', '## Parked in an aside', '%%', '',
  '<!--', '## Parked in a comment', '-->', '',
  '## Use `a*b`', '', '## Beta [[Target|linked]]', '', '## One %%aside%%', '', '## Three [link](https://x.org)', ''
].join('\n')

beforeAll(() => {
  writeVault(vault, { 'Toc3.md': TOC3, 'Target.md': '# Target\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Toc3.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('the contents block (third audit, editor 17)', () => {
  it('lists the headings the Outline lists, by the words the page shows', async () => {
    const rows = (): string[] =>
      ok(dir, 'eval', `[...document.querySelectorAll('.cm-toc__link')].map((row) => row.textContent)`).value as string[]
    expect(await until(rows, (found) => found.length > 0, 15_000)).toEqual([
      'snake_case_name',
      'Use a*b',
      'Beta linked',
      'One',
      'Three link'
    ])
  })
})
