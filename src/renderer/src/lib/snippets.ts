/**
 * Your own snippets: a prefix that expands into text with places to fill in,
 * written as VS Code writes them (`$1`, `${1:placeholder}`, `$0` for where
 * the cursor ends). CodeMirror's snippets mark fields as `${1}`, and read `#{`
 * and braces as field syntax too, so the body is translated before use.
 */

import type { Snippet } from '@shared/types'

export type { Snippet }

/** A body written for VS Code, as CodeMirror's `snippet()` reads it. */
export function toTemplate(body: string): string {
  const stops = [...body.matchAll(/(?<!\\)\$(?:(\d+)|\{(\d+))/g)].map((m) => Number(m[1] ?? m[2]))
  const last = Math.max(0, ...stops) + 1
  const field = (n: string): string => (n === '0' ? String(last) : n)
  let out = ''
  for (let i = 0; i < body.length; i++) {
    const rest = body.slice(i)
    const escaped = /^\\\$/.exec(rest)
    const placeholder = /^\$\{(\d+):([^}]*)\}/.exec(rest)
    const stop = /^\$\{?(\d+)\}?/.exec(rest)
    if (escaped) {
      out += '$'
      i += 1
    } else if (placeholder) {
      out += `\${${field(placeholder[1])}:${placeholder[2]}}`
      i += placeholder[0].length - 1
    } else if (stop && (stop[0].startsWith('${') === stop[0].endsWith('}'))) {
      out += `\${${field(stop[1])}}`
      i += stop[0].length - 1
    } else if (body[i] === '{' || body[i] === '}') {
      out += `\\${body[i]}`
    } else {
      out += body[i]
    }
  }
  return out
}

export interface SnippetProblem {
  index: number
  problem: string
}

export function snippetProblems(list: Snippet[]): SnippetProblem[] {
  const seen = new Set<string>()
  return list.flatMap((snippet, index): SnippetProblem[] => {
    const prefix = snippet.prefix.trim()
    const key = prefix.toLowerCase()
    const problem = !prefix
      ? 'Give it a prefix.'
      : /\s/.test(prefix)
        ? 'A prefix has no spaces.'
        : !snippet.body
          ? 'Give it some text.'
          : seen.has(key)
            ? `“${prefix}” is already a prefix.`
            : null
    seen.add(key)
    return problem ? [{ index, problem }] : []
  })
}

/** The snippets to offer for the word before the cursor. */
export function matchingSnippets(list: Snippet[], word: string): Snippet[] {
  const typed = word.toLowerCase()
  if (!typed) return []
  return list.filter((snippet) => snippet.prefix && snippet.prefix.toLowerCase().startsWith(typed))
}
