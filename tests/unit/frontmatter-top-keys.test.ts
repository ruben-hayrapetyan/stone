/**
 * A property is read and written at the frontmatter's top level only (PROGRESS.md decision 312). A key was found at
 * any indent, so `project:` holding `  status: draft` above `status: active` showed "draft" in the Properties panel,
 * and typing a status there rewrote the nested line at the margin: two `status` keys, which YAML refuses, and the
 * project lost its own.
 */
import fc from 'fast-check'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'
import { isListValue, readFrontmatterKey, readFrontmatterList, setFrontmatterKey, yamlScalar } from '../../src/shared/frontmatter'

const NESTED = '---\nproject:\n  status: draft\nstatus: active\n---\n# Plan\n'

describe('a property beside a nested key of the same name (decision 312)', () => {
  it('is read from the top level', () => {
    expect(readFrontmatterKey(NESTED, 'status')).toBe('active')
    expect(readFrontmatterList('---\nmeta:\n  tags: [x]\ntags: [a, b]\n---\n', 'tags')).toEqual(['a', 'b'])
    expect(isListValue('---\nmeta:\n  tags: [x]\ntags: b\n---\n', 'tags')).toBe(false)
  })

  it('is written at the top level, leaving the nested key alone', () => {
    expect(setFrontmatterKey(NESTED, 'status', 'done')).toBe('---\nproject:\n  status: draft\nstatus: done\n---\n# Plan\n')
    expect(setFrontmatterKey('---\nproject:\n  status: draft\n---\n', 'status', 'done')).toBe(
      '---\nproject:\n  status: draft\nstatus: done\n---\n'
    )
    expect(setFrontmatterKey(NESTED, 'status', null)).toBe('---\nproject:\n  status: draft\n---\n# Plan\n')
  })

  it('is not a line of a block of text', () => {
    const note = '---\nsummary: |\n  title: inside\ntitle: Real\n---\nBody'
    expect(readFrontmatterKey(note, 'title')).toBe('Real')
    expect(setFrontmatterKey(note, 'title', 'New')).toBe('---\nsummary: |\n  title: inside\ntitle: New\n---\nBody')
  })
})

describe('a property beside a nested key of the same name, for any names and values (decision 312)', () => {
  const name = fc.stringMatching(/^[a-z]{1,8}$/)
  const value = fc.stringMatching(/^[a-z]{1,8}$/)

  it('is set as YAML reads it, and the nested key keeps its value', () => {
    fc.assert(
      fc.property(name, name, value, (parent, key, next) => {
        fc.pre(parent !== key)
        const note = `---\n${parent}:\n  ${key}: nested\n${key}: top\n---\n`
        expect(readFrontmatterKey(note, key)).toBe('top')
        const yaml = setFrontmatterKey(note, key, yamlScalar(next)).split('---\n')[1]
        expect(load(yaml)).toEqual({ [parent]: { [key]: 'nested' }, [key]: next })
      })
    )
  })
})
