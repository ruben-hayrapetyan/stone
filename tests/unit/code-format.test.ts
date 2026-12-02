import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { blockAt, codeBlocks, formatterFor, withBody } from '../../src/shared/code-format'

describe('formatterFor', () => {
  const formatters = { python: 'black -q -', javascript: 'prettier --stdin-filepath x.js' }

  it('finds the command for a block by any of its language’s names', () => {
    expect(formatterFor('py', formatters)).toBe('black -q -')
    expect(formatterFor('node', formatters)).toBe('prettier --stdin-filepath x.js')
  })

  it('takes a command set under a name Stone does not know', () => {
    expect(formatterFor('json', { json: 'jq .' })).toBe('jq .')
  })

  it('has none for a language with no command, or a block with no language', () => {
    expect(formatterFor('rust', formatters)).toBeNull()
    expect(formatterFor('', formatters)).toBeNull()
    expect(formatterFor('python', { python: '   ' })).toBeNull()
  })
})

describe('blockAt', () => {
  const lines = ['intro', '```py', 'x=1', 'y =2', '```', 'after', '~~~', 'open']

  it('finds the code block a line is in, with its language and code', () => {
    expect(blockAt(lines, 2)).toEqual({ start: 1, end: 4, lang: 'py', body: 'x=1\ny =2' })
    expect(blockAt(lines, 1)).toEqual({ start: 1, end: 4, lang: 'py', body: 'x=1\ny =2' })
  })

  it('finds none outside a block, or in one left open', () => {
    expect(blockAt(lines, 0)).toBeNull()
    expect(blockAt(lines, 5)).toBeNull()
    expect(blockAt(lines, 7)).toBeNull()
    expect(blockAt(['```', 'a', '```', 'tail'], 3)).toBeNull()
  })

  it('closes a block only with a fence of its own kind, at least as long', () => {
    const lines = ['````md', '```', 'inner', '```', '~~~', '````']
    expect(blockAt(lines, 2)).toEqual({ start: 0, end: 5, lang: 'md', body: '```\ninner\n```\n~~~' })
  })

  it('reads the language from the fence’s first word', () => {
    expect(blockAt(['``` python title="x"', 'a', '```'], 1)?.lang).toBe('python')
  })
})

describe('codeBlocks', () => {
  it('lists every closed block in order, and none for one left open', () => {
    expect(codeBlocks(['```py', 'a', '```', 'text', '~~~js', 'b', '~~~', '```', 'open']).map((b) => [b.start, b.end, b.lang])).toEqual([
      [0, 2, 'py'],
      [4, 6, 'js']
    ])
    expect(codeBlocks([])).toEqual([])
  })
})

describe('withBody', () => {
  it('puts new code between the fences, dropping the line break formatters end with', () => {
    const lines = ['a', '```py', 'x=1', '```', 'b']
    expect(withBody(lines, blockAt(lines, 2)!, 'x = 1\n')).toBe('a\n```py\nx = 1\n```\nb')
  })

  it('keeps an empty block empty', () => {
    const lines = ['```py', '', '```']
    expect(withBody(lines, blockAt(lines, 1)!, '')).toBe('```py\n\n```')
  })
})

describe('code blocks, for any body', () => {
  it('give back the body they were given, less the one line break a formatter ends with', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z =]{0,8}$/), { minLength: 1, maxLength: 6 }), (body) => {
        const lines = ['top', '```py', 'old', '```']
        const text = withBody(lines, blockAt(lines, 2)!, body.join('\n'))
        expect(blockAt(text.split('\n'), 2)?.body).toBe(body.join('\n').replace(/\n$/, ''))
      })
    )
  })
})
