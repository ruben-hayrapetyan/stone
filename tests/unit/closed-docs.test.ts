import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { docsKept } from '../../src/renderer/src/lib/closed-docs'

const doc = (content: string, dirty = false) => ({ content, dirty })
const pane = (...relPaths: string[]) => ({ tabs: relPaths.map((relPath) => ({ relPath })) })

describe('docsKept', () => {
  it('lets go of a note no tab shows, and keeps those a tab in any pane shows', () => {
    const docs = { 'A.md': doc('a'), 'B.md': doc('b'), 'C.md': doc('c') }
    expect(docsKept(docs, [pane('A.md'), pane('C.md')])).toEqual({ 'A.md': doc('a'), 'C.md': doc('c') })
    expect(docsKept(docs, [])).toEqual({})
  })

  it('keeps a closed note until its last changes are saved', () => {
    const docs = { 'A.md': doc('a typed', true) }
    expect(docsKept(docs, [pane()])).toBe(docs)
    expect(docsKept({ 'A.md': doc('a typed') }, [pane()])).toEqual({})
  })

  it('gives back the same record when every note is still wanted, so nothing is drawn again', () => {
    const docs = { 'A.md': doc('a'), 'B.md': doc('b', true) }
    expect(docsKept(docs, [pane('A.md', 'A.md')])).toBe(docs)
  })
})

describe('docsKept, for any notes and tabs', () => {
  it('keeps exactly the notes a tab shows or that are not yet saved', () => {
    const name = fc.constantFrom('A.md', 'B.md', 'C.md', 'D.md', 'E.md')
    fc.assert(
      fc.property(
        fc.dictionary(name, fc.boolean()),
        fc.array(fc.array(name, { maxLength: 4 }), { maxLength: 3 }),
        (dirty, tabs) => {
          const docs = Object.fromEntries(Object.entries(dirty).map(([relPath, d]) => [relPath, doc(relPath, d)]))
          const kept = docsKept(docs, tabs.map((relPaths) => pane(...relPaths)))
          const wanted = Object.keys(docs).filter((relPath) => dirty[relPath] || tabs.flat().includes(relPath))
          expect(Object.keys(kept).sort()).toEqual(wanted.sort())
          for (const relPath of wanted) expect(kept[relPath]).toBe(docs[relPath])
        }
      )
    )
  })
})
