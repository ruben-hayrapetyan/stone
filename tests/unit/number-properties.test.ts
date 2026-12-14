/**
 * A number typed into the Properties panel or a view's cell is written so the index reads back what was typed (third
 * audit, views 4). A number was written bare, and `"02134"`, typed as a number since its text is all digits, came
 * back from an edit as `zip: 02135`, which YAML reads as the octal 1117.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { propertyScalar, setProperty } from '@shared/frontmatter'
import { parseNote } from '../../src/main/vault/parse'

const STAT = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const readBack = (value: string): unknown => {
  const written = setProperty('---\nzip: "02134"\n---\n', 'zip', value, 'number')
  return parseNote('N.md', '/v/N.md', written, STAT).meta.frontmatter.zip
}

describe('a number property written (third audit, canvas-views 4)', () => {
  it('stays bare when YAML reads it as the number typed', () => {
    for (const typed of ['42', '-7', '0', '0.5', '-12.75', '3e5']) expect(propertyScalar('number', typed)).toBe(typed)
    expect(readBack('2135')).toBe(2135)
  })

  it('is quoted when YAML would read it as another value: a leading zero, or underscores', () => {
    expect(propertyScalar('number', '02135')).toBe("'02135'")
    expect(propertyScalar('number', '0049301235')).toBe("'0049301235'")
    expect(propertyScalar('number', '1_000')).toBe("'1_000'")
    expect(readBack('02135')).toBe('02135')
  })

  it('is written as text YAML keeps when it is no number at all', () => {
    expect(propertyScalar('number', 'about 5')).toBe('about 5')
    expect(propertyScalar('number', 'yes')).toBe("'yes'")
    expect(readBack('yes')).toBe('yes')
  })
})

describe('a number property written, for any digits typed', () => {
  it('reads back as the number typed, or as the very text typed', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^-?[0-9_]{1,8}(\.[0-9]{1,3})?$/), (typed) => {
        const back = readBack(typed)
        // YAML reads `-0` as 0, the same number; adding 0 makes either zero +0.
        if (typeof back === 'number') expect(back + 0).toBe(Number(typed) + 0)
        else expect(back).toBe(typed)
      })
    )
  })
})
