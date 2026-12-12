/**
 * A line holding a long run of `[` is read for links in a moment (PROGRESS.md decision 325). The link patterns let a
 * name and what follows it both take `[`, so every split of the run was tried from every start: 1,000 took half a
 * second, 2,000 three, 6,000 over a minute, and a note pasted with one held up whatever read it.
 */
import { describe, expect, it } from 'vitest'
import { linkLines } from '../../src/shared/link-lines'
import { rewriteLinks } from '../../src/shared/link-rewrite'

const renamed = { source: { before: 'Note.md', after: 'Note.md' }, moves: new Map([['Plan.md', 'Plan 2.md']]), resolve: () => 'Plan.md' }
const run = '['.repeat(3000)

const timed = (read: () => unknown): number => {
  const start = performance.now()
  read()
  return performance.now() - start
}

describe('a line with a long run of brackets (decision 325)', () => {
  it('is read for links in well under a second, and the next line’s link is found', () => {
    let found: { line: number }[] = []
    expect(timed(() => (found = linkLines(`${run}\nSee [[Plan]].`, (name) => name === 'Plan')))).toBeLessThan(1000)
    expect(found.map((one) => one.line)).toEqual([1])
    expect(timed(() => linkLines(`![[${run}`, () => true))).toBeLessThan(1000)
  }, 120_000)

  it('is rewritten after a rename in well under a second, and the next line’s link is', () => {
    let rewritten = ''
    expect(timed(() => (rewritten = rewriteLinks(`${run}\n[[Plan]]`, renamed)))).toBeLessThan(1000)
    expect(rewritten).toBe(`${run}\n[[Plan 2]]`)
  }, 120_000)

  it('keeps what follows a name, by heading, block, label or escaped pipe', () => {
    expect(rewriteLinks('[[Plan#Goals|the goals]] [[Plan^b1]] [[Plan\\|table cell]] ![[Plan]]', renamed)).toBe(
      '[[Plan 2#Goals|the goals]] [[Plan 2^b1]] [[Plan 2\\|table cell]] ![[Plan 2]]'
    )
    expect(linkLines('See [[Plan#Goals|the goals]] and [[Other]].', (name) => name === 'Plan')).toHaveLength(1)
  })
})
