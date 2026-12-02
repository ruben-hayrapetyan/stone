import { snippet, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { useStone } from '../store'
import { matchingSnippets, toTemplate } from '../lib/snippets'

/**
 * Your own snippets in the completion list. Read from the settings on each
 * request, so a snippet added in Settings works in the editor already open.
 */
export function snippetSource(context: CompletionContext): CompletionResult | null {
  const list = useStone.getState().settings?.snippets ?? []
  if (list.length === 0) return null
  const word = context.matchBefore(/\S+$/)
  if (!word) return null
  const found = matchingSnippets(list, word.text)
  if (found.length === 0) return null
  return {
    from: word.from,
    options: found.map((one) => ({
      label: one.prefix,
      detail: one.description || one.body.split('\n')[0],
      type: 'text',
      // Above the names read off the note: a prefix someone chose is the likelier wish.
      boost: 50,
      apply: snippet(toTemplate(one.body))
    })),
    validFor: /^\S*$/
  }
}
