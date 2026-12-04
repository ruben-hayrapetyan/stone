import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { branchLabel, parseBranch } from '../../src/shared/git'

/** What `git status --porcelain=v2 --branch -z --untracked-files=no` prints: NUL-separated entries. */
const status = (...entries: string[]): string => entries.map((e) => `${e}\u0000`).join('')

describe('parseBranch', () => {
  it('reads the branch, its commit, its upstream and how far apart they are', () => {
    expect(
      parseBranch(status('# branch.oid 1a2b3c4d5e6f', '# branch.head main', '# branch.upstream origin/main', '# branch.ab +2 -1', '1 .M N... 100644 100644 100644 aa bb notes/Plan.md'))
    ).toEqual({ head: 'main', commit: '1a2b3c4d5e6f', upstream: 'origin/main', ahead: 2, behind: 1 })
  })

  it('has no upstream and nothing ahead or behind when the branch tracks nothing', () => {
    expect(parseBranch(status('# branch.oid 1a2b3c4', '# branch.head work/notes'))).toEqual({
      head: 'work/notes',
      commit: '1a2b3c4',
      upstream: null,
      ahead: 0,
      behind: 0
    })
  })

  it('knows a repository with no commits yet, and a detached head', () => {
    expect(parseBranch(status('# branch.oid (initial)', '# branch.head main'))).toMatchObject({ head: 'main', commit: null })
    expect(parseBranch(status('# branch.oid 9f8e7d6c5b4a', '# branch.head (detached)'))).toMatchObject({ head: null, commit: '9f8e7d6c5b4a' })
  })

  it('takes output with no headers as no branch at all', () => {
    expect(parseBranch('')).toEqual({ head: null, commit: null, upstream: null, ahead: 0, behind: 0 })
  })
})

describe('branchLabel', () => {
  it('names the branch, with arrows for commits not yet pushed or pulled', () => {
    expect(branchLabel({ head: 'main', commit: 'abc', upstream: 'origin/main', ahead: 0, behind: 0 })).toBe('main')
    expect(branchLabel({ head: 'main', commit: 'abc', upstream: 'origin/main', ahead: 2, behind: 0 })).toBe('main ↑2')
    expect(branchLabel({ head: 'main', commit: 'abc', upstream: 'origin/main', ahead: 0, behind: 3 })).toBe('main ↓3')
    expect(branchLabel({ head: 'main', commit: 'abc', upstream: 'origin/main', ahead: 1, behind: 4 })).toBe('main ↑1 ↓4')
  })

  it('shows the short commit when no branch is checked out', () => {
    expect(branchLabel({ head: null, commit: '9f8e7d6c5b4a', upstream: null, ahead: 0, behind: 0 })).toBe('9f8e7d6')
    expect(branchLabel({ head: null, commit: null, upstream: null, ahead: 0, behind: 0 })).toBe('')
  })
})

describe('parseBranch, for any branch', () => {
  const name = fc.stringMatching(/^[a-z][a-z0-9/._-]{0,20}$/)
  it('reads back the name and counts it was given, whatever entries follow', () => {
    fc.assert(
      fc.property(name, fc.nat(999), fc.nat(999), fc.array(fc.constantFrom('1 .M N... a b c d e f.md', '? new.md', '2 R. N... x y z w v R100 a.md\u0000b.md'), { maxLength: 4 }), (head, ahead, behind, rest) => {
        const parsed = parseBranch(status('# branch.oid abcdef1', `# branch.head ${head}`, `# branch.upstream origin/${head}`, `# branch.ab +${ahead} -${behind}`, ...rest))
        expect(parsed).toEqual({ head, commit: 'abcdef1', upstream: `origin/${head}`, ahead, behind })
      })
    )
  })
})
