/**
 * A markdown link reads as its words: `[site](https://example.com)` shows "site" (PROGRESS.md decision 299). The
 * editor hid the brackets and parentheses and left the address standing against the words, "sitehttps://example.com",
 * on every line the caret was not on.
 */
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { ensureSyntaxTree } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { addressPart } from '../../src/renderer/src/editor/link-marks'

/** What the editor hides after each link's words, read from the tree it parses the note into. */
function hiddenAfterWords(text: string): string[] {
  const state = EditorState.create({ doc: text, extensions: [markdown({ base: markdownLanguage })] })
  const hidden: string[] = []
  ensureSyntaxTree(state, state.doc.length)!.iterate({
    enter: (node) => {
      if (node.name !== 'Link') return
      const part = addressPart(node.node, state.doc)
      hidden.push(part ? text.slice(part.from, part.to) : '')
    }
  })
  return hidden
}

describe('a markdown link’s address (decision 299)', () => {
  it('is hidden with its parentheses, whatever it points to', () => {
    expect(hiddenAfterWords('See [site](https://example.com) here.')).toEqual(['(https://example.com)'])
    expect(hiddenAfterWords('[plan](Other.md) and [up](../Up.md#Part)')).toEqual(['(Other.md)', '(../Up.md#Part)'])
  })

  it('is hidden with its title and its angle brackets', () => {
    expect(hiddenAfterWords('[plan](Other.md "The plan")')).toEqual(['(Other.md "The plan")'])
    expect(hiddenAfterWords('[the plan](<My Plan.md>)')).toEqual(['(<My Plan.md>)'])
  })

  it('is nothing for brackets with no address, and for a title that runs onto the next line', () => {
    expect(hiddenAfterWords('See [1] here.')).toEqual([''])
    expect(hiddenAfterWords('[plan](Other.md "The\nplan")')).toEqual([''])
  })
})

describe('a markdown link’s address, for any words and address (decision 299)', () => {
  it('is the parenthesised part after the words', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z][a-z ]{0,6}[a-z]$/), fc.stringMatching(/^[a-z][a-z./#-]{0,10}$/), (words, address) => {
        expect(hiddenAfterWords(`Go [${words}](${address}) now.`)).toEqual([`(${address})`])
      })
    )
  })
})
