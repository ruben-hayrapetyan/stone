import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { isCaseAlias } from '../../src/main/vault/case-alias'

describe('isCaseAlias, a path that names another by its case alone (decision 434)', () => {
  it('takes a note named by its old case as an alias of the renamed one', () => {
    expect(isCaseAlias('Chores.md', 'chores.md')).toBe(true)
  })

  it('takes a note under a folder named by its old case as an alias', () => {
    expect(isCaseAlias('People/Bob.md', 'people/Bob.md')).toBe(true)
  })

  it('does not take a path spelled as the disk spells it as an alias', () => {
    expect(isCaseAlias('people/Bob.md', 'people/Bob.md')).toBe(false)
  })

  it('does not take a note reached through a link to another place as an alias', () => {
    expect(isCaseAlias('Linked/Bob.md', '../Elsewhere/Bob.md')).toBe(false)
  })
})

describe('isCaseAlias, for any path', () => {
  const name = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,10}$/)
  const relPath = fc.array(name, { minLength: 1, maxLength: 3 }).map((parts) => `${parts.join('/')}.md`)

  it('never takes a path for an alias of itself', () => {
    fc.assert(
      fc.property(relPath, (asked) => {
        expect(isCaseAlias(asked, asked)).toBe(false)
      })
    )
  })

  it('takes a path for an alias of its other case exactly when the two differ', () => {
    fc.assert(
      fc.property(relPath, (asked) => {
        const upper = asked.toUpperCase()
        expect(isCaseAlias(asked, upper)).toBe(asked !== upper)
      })
    )
  })
})
