import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { hoverBlocks } from '@shared/hover-markdown'

describe('hoverBlocks', () => {
  it('reads what clangd sends: a heading, rules, lines of text and a fenced signature', () => {
    const clangd = '### function `add`\n\n---\n→ `int`\nParameters:\n- `int a`\n\n---\n```cpp\nint add(int a, int b)\n```'
    expect(hoverBlocks(clangd)).toEqual([
      { kind: 'heading', parts: [{ text: 'function ' }, { text: 'add', code: true }] },
      { kind: 'rule' },
      { kind: 'text', parts: [{ text: '→ ' }, { text: 'int', code: true }, { text: '\nParameters:\n- ' }, { text: 'int a', code: true }] },
      { kind: 'rule' },
      { kind: 'code', lang: 'cpp', text: 'int add(int a, int b)' }
    ])
  })

  it('keeps paragraphs apart, and drops the backslash from a character written as itself', () => {
    expect(hoverBlocks('First\\_line\n\nSecond')).toEqual([
      { kind: 'text', parts: [{ text: 'First_line' }] },
      { kind: 'text', parts: [{ text: 'Second' }] }
    ])
  })

  it('marks bold text, and shows a link as its words only', () => {
    expect(hoverBlocks('**Returns** the [sum](https://example.com) of both')).toEqual([
      { kind: 'text', parts: [{ text: 'Returns', strong: true }, { text: ' the sum of both' }] }
    ])
  })

  it('takes a fence left open as code to the end, and a fence with ~~~ as one', () => {
    expect(hoverBlocks('~~~\nx = 1\n~~~\n```python\ny = 2')).toEqual([
      { kind: 'code', lang: '', text: 'x = 1' },
      { kind: 'code', lang: 'python', text: 'y = 2' }
    ])
  })

  it('gives nothing for blank text', () => {
    expect(hoverBlocks('\n  \n')).toEqual([])
  })
})

describe('hoverBlocks, for any text with no markdown in it', () => {
  it('keeps every word, in order', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z]{1,8}$/), { minLength: 1, maxLength: 8 }), (words) => {
        const blocks = hoverBlocks(words.join(' '))
        expect(blocks).toEqual([{ kind: 'text', parts: [{ text: words.join(' ') }] }])
      })
    )
  })
})
