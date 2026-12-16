import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { keptParse, searchChanges, type CachedNote } from '../../src/main/vault/index-cache'
import { parseNote } from '../../src/main/vault/parse'

const TODAY = '2026-12-15'
const stat = { mtimeMs: 1000, birthtimeMs: 500, size: 40 }
const file = (absPath = '/vault/Plans.md', at = stat) => ({ absPath, ...at })

/** A note as an earlier launch read and kept it. */
const kept = (text: string, hash: string, day = TODAY): CachedNote => {
  const { meta, tasks } = parseNote('Plans.md', '/old/vault/Plans.md', text, { mtimeMs: 1, birthtimeMs: 1, size: 1 })
  return { hash, meta, tasks, day }
}

describe('keptParse', () => {
  it('gives back the note as it was read, when its text is the one kept', () => {
    const text = '# Plans\n\n- [ ] book the hall #event\n'
    const parsed = keptParse(kept(text, 'h1'), 'h1', text, TODAY, file())
    const fresh = parseNote('Plans.md', '/vault/Plans.md', text, stat)
    expect(parsed).toEqual(fresh)
  })

  it('takes where the file is, its times and its size from the file now, not from the earlier launch', () => {
    const text = '# Plans\n'
    const moved = file('/moved/Plans.md', { mtimeMs: 9, birthtimeMs: 8, size: 7 })
    const parsed = keptParse(kept(text, 'h1'), 'h1', text, TODAY, moved)
    expect(parsed?.meta).toMatchObject({ path: '/moved/Plans.md', mtime: 9, ctime: 8, size: 7 })
  })

  it('has nothing for a note not kept, or whose text has changed since', () => {
    expect(keptParse(undefined, 'h1', '# Plans\n', TODAY, file())).toBeNull()
    expect(keptParse(kept('# Plans\n', 'h1'), 'h2', '# Plans, changed\n', TODAY, file())).toBeNull()
  })

  it('reads again a note kept on an earlier day whose tasks say @today, @tomorrow or @yesterday', () => {
    for (const word of ['@today', '@Tomorrow', '@yesterday']) {
      const text = `- [ ] call the venue ${word}\n`
      expect(keptParse(kept(text, 'h1', '2026-12-14'), 'h1', text, TODAY, file())).toBeNull()
      expect(keptParse(kept(text, 'h1'), 'h1', text, TODAY, file())).not.toBeNull()
    }
    const plain = '- [ ] call the venue 📅 2026-12-20\n'
    expect(keptParse(kept(plain, 'h1', '2026-12-14'), 'h1', plain, TODAY, file())).not.toBeNull()
  })
})

describe('searchChanges', () => {
  it('drops the kept entries of notes changed or gone, and adds the notes changed or new', () => {
    const kept = { 'Same.md': 'a', 'Changed.md': 'b', 'Gone.md': 'c' }
    const now = new Map([['Same.md', 'a'], ['Changed.md', 'B'], ['New.md', 'd']])
    expect(searchChanges(kept, now)).toEqual({ drop: ['Changed.md', 'Gone.md'], add: ['Changed.md', 'New.md'] })
  })

  it('has nothing to do when every note is as kept', () => {
    expect(searchChanges({ 'A.md': 'a' }, new Map([['A.md', 'a']]))).toEqual({ drop: [], add: [] })
  })
})

describe('searchChanges, for any notes kept and any now', () => {
  it('leaves the kept index holding exactly the notes now, each at its text now', () => {
    const notes = fc.dictionary(fc.constantFrom('A.md', 'B.md', 'C.md', 'D.md'), fc.constantFrom('x', 'y'))
    fc.assert(
      fc.property(notes, notes, (before, after) => {
        const { drop, add } = searchChanges(before, new Map(Object.entries(after)))
        const index = new Map(Object.entries(before))
        for (const relPath of drop) index.delete(relPath)
        for (const relPath of add) {
          expect(index.has(relPath)).toBe(false)
          index.set(relPath, after[relPath])
        }
        expect(Object.fromEntries(index)).toEqual(after)
      })
    )
  })
})
