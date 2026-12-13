import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { runRegexJob, type RegexJob } from '../../src/main/vault/regex-search'
import { lineMatches } from '../../src/shared/search-lines'

const files: Record<string, string> = {
  '/v/Tasks.md': '# Tasks\n\n- [ ] Ship it\n- [x] Done\n- [ ] Write it up\n',
  '/v/Plain.md': 'No tasks here\n',
  '/v/Windows.md': '- [ ] one\r\n- [ ] two\r\n'
}
const read = async (path: string): Promise<string> => {
  if (!(path in files)) throw new Error(`ENOENT: ${path}`)
  return files[path]
}
const job = (source: string, notes: string[], limit = 40, flags = 'm'): RegexJob => ({
  source,
  flags,
  limit,
  notes: notes.map((path) => ({ relPath: path.slice(3), path }))
})

describe('runRegexJob', () => {
  it('lists the notes that match, with each matching line and the note’s count', async () => {
    const found = await runRegexJob(job('^- \\[ \\]', ['/v/Tasks.md', '/v/Plain.md']), read, () => undefined)
    const shown = lineMatches(files['/v/Tasks.md'], /^- \[ \]/m)
    expect(shown.map((match) => match.line)).toEqual([2, 4])
    expect(found).toEqual([{ relPath: 'Tasks.md', count: 2, shown }])
  })

  it('reads a note’s Windows line endings as plain ones', async () => {
    const [found] = await runRegexJob(job('one\\n- ', ['/v/Windows.md']), read, () => undefined)
    expect(found.count).toBe(1)
  })

  it('passes over a note it cannot read', async () => {
    const found = await runRegexJob(job('Ship', ['/v/Gone.md', '/v/Tasks.md']), read, () => undefined)
    expect(found.map((note) => note.relPath)).toEqual(['Tasks.md'])
  })

  it('stops at the limit', async () => {
    const found = await runRegexJob(job('o', ['/v/Tasks.md', '/v/Plain.md', '/v/Windows.md'], 2), read, () => undefined)
    expect(found.map((note) => note.relPath)).toEqual(['Tasks.md', 'Plain.md'])
  })

  it('says when it starts each note, so a note that takes too long can be told from a long vault', async () => {
    const started: number[] = []
    await runRegexJob(job('x', ['/v/Tasks.md', '/v/Plain.md']), read, () => started.push(started.length))
    expect(started).toEqual([0, 1])
  })
})

describe('runRegexJob, for any text', () => {
  it('counts what a global search of the text counts', async () => {
    const pattern = fc.constantFrom('a', 'ab', '^b', 'a$', 'b+')
    await fc.assert(
      fc.asyncProperty(fc.stringMatching(/^[ab\n]{0,30}$/), pattern, async (text, re) => {
        const [found] = await runRegexJob(job(re, ['/t']), async () => text, () => undefined)
        expect(found?.count ?? 0).toBe(text.match(new RegExp(re, 'gm'))?.length ?? 0)
      })
    )
  })
})
