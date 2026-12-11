import { CompletionContext } from '@codemirror/autocomplete'
import fc from 'fast-check'
import { EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { codeComplete } from '../../src/renderer/src/editor/intellisense'

/** The labels offered with the caret at `|` in the note. */
function offered(note: string): string[] {
  const pos = note.indexOf('|')
  const state = EditorState.create({ doc: note.replace('|', ''), selection: { anchor: pos } })
  return codeComplete(new CompletionContext(state, pos, false))?.options.map((option) => option.label) ?? []
}

describe('suggestions in a code block (decision 157)', () => {
  it('does not offer the word being typed, made a name by its own half-typed line', () => {
    expect(offered('```python\nAnn|name = input("Name: ")\n```\n')).not.toContain('Annname')
  })

  it('still offers that name when another line declares it', () => {
    expect(offered('```python\nAnnname = 1\nAnn|name = 2\n```\n')).toContain('Annname')
  })

  it('offers a name declared on another line of the block, and one from a block above', () => {
    const labels = offered('```python\nwidth = 1\n```\n\n```python\ntotal = 2\nt|\n```\n')
    expect(labels).toContain('total')
    expect(offered('```python\nwidth = 1\n```\n\n```python\nw|\n```\n')).toContain('width')
  })
})

describe('suggestions in a code block, for any word typed in front of a declared name', () => {
  it('never offers the word the two make together, unless another line declares it', () => {
    const word = fc.stringMatching(/^[a-z]{1,6}$/)
    // A digit at the end, so the two never make a keyword such as `or`, which is offered as one.
    const declared = fc.stringMatching(/^[a-z]{1,5}[0-9]$/)
    fc.assert(
      fc.property(word, declared, fc.boolean(), (typed, name, declaredAbove) => {
        const above = declaredAbove ? `${typed}${name} = 0\n` : ''
        const labels = offered(`\`\`\`python\n${above}${typed}|${name} = 1\n\`\`\`\n`)
        expect(labels.includes(typed + name)).toBe(declaredAbove)
      })
    )
  })
})
