/**
 * Brackets with no address read as typed: `[1]`, `[TODO]`, `[a note][ref]`, `![pic]`, and a `[ref]: address` line
 * (PROGRESS.md decision 300). Stone follows none of them, and GitHub shows them as typed unless a definition names
 * them. The editor drew each as a link with its brackets gone, so "See [1]" read "See 1", underlined, and a click
 * did nothing. A footnote's `[^1]` stays a footnote.
 */
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { ensureSyntaxTree } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { typedAsIs } from '../../src/renderer/src/editor/link-marks'

const NODES = new Set(['Link', 'Image', 'LinkReference', 'Autolink'])

/** Each link-like node in the text, with whether the editor leaves its brackets as typed. */
function readings(text: string): Array<[string, boolean]> {
  const state = EditorState.create({ doc: text, extensions: [markdown({ base: markdownLanguage })] })
  const found: Array<[string, boolean]> = []
  ensureSyntaxTree(state, state.doc.length)!.iterate({
    enter: (node) => {
      if (NODES.has(node.name)) found.push([text.slice(node.from, node.to), typedAsIs(node.node, state.doc)])
    }
  })
  return found
}

describe('brackets with no address (decision 300)', () => {
  it('read as typed: a number, a word, a reference link and a picture with no address', () => {
    expect(readings('See [1] and [TODO] here.')).toEqual([['[1]', true], ['[TODO]', true]])
    expect(readings('[a note][ref] and [b][]')).toEqual([['[a note][ref]', true], ['[b][]', true]])
    expect(readings('A ![pic] here.')).toEqual([['![pic]', true]])
  })

  it('read as typed in a reference definition, which Stone does not follow', () => {
    expect(readings('[ref]: Other.md')).toEqual([['[ref]: Other.md', true]])
  })

  it('leave a link, a picture and an autolink with an address drawn, and a footnote a footnote', () => {
    expect(readings('[site](https://example.com) ![p](a.png) <https://example.com>')).toEqual([
      ['[site](https://example.com)', false],
      ['![p](a.png)', false],
      ['<https://example.com>', false]
    ])
    expect(readings('A note[^1].')).toEqual([['[^1]', false]])
  })
})

describe('brackets, for any words (decision 300)', () => {
  it('read as typed alone and as a link with an address', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z][a-z ]{0,6}[a-z]$/), (words) => {
        expect(readings(`See [${words}] now.`)).toEqual([[`[${words}]`, true]])
        expect(readings(`See [${words}](Other.md) now.`)).toEqual([[`[${words}](Other.md)`, false]])
      })
    )
  })
})
