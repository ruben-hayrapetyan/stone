/**
 * Brackets and quotes that come in pairs, as VS Code handles them: which ones
 * close themselves as they are typed, where they must not, what a selection is
 * wrapped in, and where Go to Bracket goes. The tables follow VS Code's own
 * language settings (`extensions/<language>/language-configuration.json`):
 * `brackets` is its `autoClosingPairs`, `notIn` their `notIn` lists, `before`
 * its `autoCloseBefore`, and `surround` its `surroundingPairs`.
 */

import { ownEntry } from './own-entry'

export type PairContext = 'prose' | 'text' | 'script' | 'python' | 'shell' | 'go' | 'rust' | 'code'

export interface PairRules {
  /** The openers that close themselves when typed; a triple of quotes counts as one. */
  brackets: string[]
  /** Besides whitespace and the end of the line, what an opener may be typed in front of and still close. */
  before: string
  /** Letters a string may start with, as Python's f"…", which do not stop its quote closing. */
  stringPrefixes?: string[]
  /** Openers that stay open in a string or a comment. */
  notIn: Record<string, ('string' | 'comment')[]>
  /** What typing each key over a selection wraps it in. */
  surround: Record<string, string>
}

const CLOSERS: Record<string, string> = { '(': ')', '[': ']', '{': '}', '<': '>' }

/** VS Code's default, for every language that does not set its own. */
const BEFORE = ';:.,=}])>'

const BRACKETS = ['(', '[', '{']

function surrounding(keys: string): Record<string, string> {
  return Object.fromEntries([...keys].map((key) => [key, CLOSERS[key] ?? key]))
}

const RULES: Record<PairContext, PairRules> = {
  // Markdown closes no quotes: in prose a ' is far more often an apostrophe.
  // `<` is left open too, unlike VS Code, so "a < b" does not grow a ">".
  prose: { brackets: BRACKETS, before: BEFORE, notIn: {}, surround: surrounding('([{`_*\'"<~$') },
  text: { brackets: BRACKETS, before: BEFORE, notIn: {}, surround: surrounding('([{\'"`') },
  script: {
    brackets: [...BRACKETS, "'", '"', '`'],
    before: BEFORE + '`',
    notIn: { "'": ['string', 'comment'], '"': ['string'], '`': ['string', 'comment'] },
    surround: surrounding('([{\'"`<')
  },
  python: {
    brackets: [...BRACKETS, "'", '"', "'''", '"""'],
    before: BEFORE,
    stringPrefixes: ['f', 'F', 'r', 'R', 'u', 'U', 'b', 'B', 'rb', 'Rb', 'rB', 'RB', 'br', 'bR', 'Br', 'BR', 'fr', 'Fr', 'fR', 'FR', 'rf', 'rF', 'Rf', 'RF'],
    notIn: { "'": ['string', 'comment'], '"': ['string'], "'''": ['string', 'comment'], '"""': ['string'] },
    surround: surrounding('([{"\'`')
  },
  shell: {
    brackets: [...BRACKETS, "'", '"', '`'],
    before: BEFORE,
    notIn: { "'": ['string'], '"': ['string'], '`': ['string'] },
    surround: surrounding('([{"\'`')
  },
  go: {
    brackets: [...BRACKETS, "'", '"', '`'],
    before: BEFORE,
    notIn: { "'": ['string', 'comment'], '"': ['string'], '`': ['string', 'comment'] },
    surround: surrounding('([{"\'`')
  },
  // A ' in Rust is as often a lifetime as a character.
  rust: { brackets: [...BRACKETS, '"'], before: BEFORE, notIn: { '"': ['string'] }, surround: surrounding('([{"\'`') },
  code: {
    brackets: [...BRACKETS, "'", '"'],
    before: BEFORE,
    notIn: { "'": ['string', 'comment'], '"': ['string'] },
    surround: surrounding('([{\'"`')
  }
}

const NAMES: Record<string, PairContext> = {}
const name = (context: PairContext, ...names: string[]): void => names.forEach((n) => (NAMES[n] = context))
name('script', 'javascript', 'js', 'jsx', 'node', 'mjs', 'cjs', 'typescript', 'ts', 'tsx', 'mts', 'cts')
name('python', 'python', 'py', 'python3')
name('shell', 'bash', 'sh', 'zsh', 'shell')
name('go', 'go', 'golang')
name('rust', 'rust', 'rs')
name('text', '', 'text', 'txt', 'plain', 'plaintext', 'csv', 'tsv', 'log')
name('prose', 'md', 'markdown')

/** The rules for a fence's info string: its first word, without the `!` that turns suggestions off. */
export function pairContext(info: string): PairContext {
  const word = info.trim().toLowerCase().split(/[\s,{]/)[0].replace(/^!/, '')
  return ownEntry(NAMES, word) ?? 'code'
}

export function pairContextForFile(fileName: string): PairContext {
  const dot = fileName.lastIndexOf('.')
  return dot > 0 ? pairContext(fileName.slice(dot + 1)) : 'text'
}

export function pairRules(context: PairContext): PairRules {
  return RULES[context]
}

/** Whether an opener typed in a string or a comment is left without its closer. */
export function staysOpen(open: string, where: 'string' | 'comment' | null, rules: PairRules): boolean {
  return where !== null && (rules.notIn[open] ?? []).includes(where)
}

/** The closer a selection gets when `key` is typed over it, or null when the key replaces it as usual. */
export function surroundWith(key: string, rules: PairRules): string | null {
  return rules.surround[key] ?? null
}

/** The pair that inserted text is, when it is an opener typed and closed in one go. */
/**
 * Whether typed text could be an opener with its closer in some context: what has to be true before the context is
 * worked out. Working it out parses up to the caret, which every letter typed did for nothing (decision 654).
 */
export function couldBePair(inserted: string): boolean {
  if (inserted.length === 0 || inserted.length % 2 !== 0) return false
  const open = inserted.slice(0, inserted.length / 2)
  return (CLOSERS[open] ?? open) === inserted.slice(inserted.length / 2)
}

export function autoClosedPair(inserted: string, rules: PairRules): { open: string; close: string } | null {
  for (const open of rules.brackets) {
    const close = CLOSERS[open] ?? open
    if (inserted === open + close) return { open, close }
  }
  return null
}

const OPENERS = '([{'
const CLOSING = ')]}'

/** The index of the bracket that matches the one at `at`, or null. */
function matchAt(text: string, at: number, skip: (i: number) => boolean): number | null {
  const opening = OPENERS.includes(text[at])
  const step = opening ? 1 : -1
  const stack: string[] = []
  for (let i = at; i >= 0 && i < text.length; i += step) {
    const ch = text[i]
    if (skip(i) || !(OPENERS + CLOSING).includes(ch)) continue
    const isOpen = OPENERS.includes(ch) === opening
    if (isOpen) {
      stack.push(ch)
      continue
    }
    const expected = stack.pop() as string
    const pairs = opening ? OPENERS.indexOf(expected) === CLOSING.indexOf(ch) : CLOSING.indexOf(expected) === OPENERS.indexOf(ch)
    if (!pairs) return null
    if (stack.length === 0) return i
  }
  return null
}

const nothing = (): boolean => false

/** The nearest pair of brackets around `pos`: the opener before it and its closer at or after it. */
export function enclosingPair(text: string, pos: number, skip: (i: number) => boolean = nothing): { open: number; close: number } | null {
  let depth = 0
  for (let i = pos - 1; i >= 0; i--) {
    if (skip(i)) continue
    if (CLOSING.includes(text[i])) depth++
    else if (OPENERS.includes(text[i])) {
      if (depth > 0) {
        depth--
        continue
      }
      const close = matchAt(text, i, skip)
      return close === null || close < pos ? null : { open: i, close }
    }
  }
  return null
}

const isBracket = (text: string, i: number, skip: (i: number) => boolean): boolean =>
  i >= 0 && i < text.length && (OPENERS + CLOSING).includes(text[i]) && !skip(i)

/**
 * Where Go to Bracket puts the caret, just before the bracket it goes to.
 * From a bracket touching the caret, the one before it first, it goes to the
 * match; from inside a pair, to its closer; elsewhere, to the next bracket.
 */
export function bracketJump(text: string, pos: number, skip: (i: number) => boolean = nothing): number | null {
  for (const at of [pos - 1, pos]) {
    if (!isBracket(text, at, skip)) continue
    const match = matchAt(text, at, skip)
    if (match !== null && match !== pos) return match
  }
  const pair = enclosingPair(text, pos, skip)
  if (pair && pair.close !== pos) return pair.close
  for (let i = pos; i < text.length; i++) {
    if (isBracket(text, i, skip)) return i === pos ? null : i
  }
  return null
}
