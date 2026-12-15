import { describe, expect, it } from 'vitest'
import { customPropertiesRead, rootBlock } from '../../src/shared/css-vars'

describe('the theme values a style sheet reads, for a page with no theme (decision 662)', () => {
  it('lists each custom property a text reads, once, in the order first read', () => {
    const css = '.viz { color: var(--ink); stroke: var( --line, red); } .b { fill: var(--ink) } .c { --own: 1px }'
    expect(customPropertiesRead(css)).toEqual(['--ink', '--line'])
  })

  it('lists nothing for a text that reads none', () => {
    expect(customPropertiesRead('p { color: red }')).toEqual([])
  })

  it('writes the values as one root block, leaving out those with no value', () => {
    const block = rootBlock([['--ink', ' #222 '], ['--gone', ''], ['--line', '#ccc']])
    expect(block).toBe(':root { --ink: #222; --line: #ccc; }')
  })

  it('writes nothing when no value is set', () => {
    expect(rootBlock([['--gone', '  ']])).toBe('')
  })
})
