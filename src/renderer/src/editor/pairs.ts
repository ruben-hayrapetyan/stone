import { EditorSelection, EditorState, Facet, Prec, StateField, type Extension, type TransactionSpec } from '@codemirror/state'
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import type { SyntaxNode, Tree } from '@lezer/common'
import {
  autoClosedPair,
  bracketJump,
  couldBePair,
  enclosingPair,
  pairContext,
  pairRules,
  staysOpen,
  surroundWith,
  type PairContext,
  type PairRules
} from '@shared/pairs'

/**
 * Brackets and quotes as VS Code types them (`@shared/pairs` has the rules).
 * CodeMirror's `closeBrackets` does the closing and the typing over; this
 * tells it which pairs close where, and adds what it does not do: wrapping a
 * selection in Markdown's marks, leaving a quote open in a string or a
 * comment, deleting a pair only when it was closed for you, and Go to Bracket
 * from anywhere inside a pair.
 */

/** Set for a code file, which is one language throughout; a note works it out at each position. */
const fileContext = Facet.define<PairContext, PairContext | null>({ combine: (values) => values[0] ?? null })

/** Go to Bracket looks this far either way in prose, as CodeMirror's bracket matching does. */
const SCAN_DISTANCE = 10_000

// How long a key may wait for the parser to reach the caret; past it, what has been parsed is read as it stands.
const PARSE_BUDGET_MS = 50

/**
 * The syntax tree parsed at least as far as `pos`. A state's own tree reaches only what the editor has parsed so far,
 * and a code block past it read as prose, its quotes left open, or a string in it as code (decision 365).
 */
function treeTo(state: EditorState, pos: number): Tree {
  return ensureSyntaxTree(state, Math.min(pos + 1, state.doc.length), PARSE_BUDGET_MS) ?? syntaxTree(state)
}

function fencedCodeAt(state: EditorState, pos: number): SyntaxNode | null {
  for (let node: SyntaxNode | null = treeTo(state, pos).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === 'FencedCode') return node
  }
  return null
}

/** Where a code block's code starts and ends, between its fence lines. */
function blockBody(state: EditorState, block: SyntaxNode): { from: number; to: number } {
  const from = state.doc.lineAt(block.from).to + 1
  const last = state.doc.lineAt(block.to)
  const closed = last.number > state.doc.lineAt(block.from).number && /^\s*(`{3,}|~{3,})\s*$/.test(last.text)
  // An empty block's body ends before it starts: every position in it is on a fence line.
  return { from, to: closed ? last.from - 1 : block.to }
}

export function pairContextAt(state: EditorState, pos: number): PairContext {
  const file = state.facet(fileContext)
  if (file) return file
  const block = fencedCodeAt(state, pos)
  if (!block) return 'prose'
  const body = blockBody(state, block)
  if (pos < body.from || pos > body.to) return 'text'
  const info = block.getChild('CodeInfo')
  return pairContext(info ? state.sliceDoc(info.from, info.to) : '')
}

const rulesAt = (state: EditorState, pos: number): PairRules => pairRules(pairContextAt(state, pos))

/** Whether the caret at `pos` is inside a string or a comment of the code around it. */
function stringOrComment(state: EditorState, pos: number): 'string' | 'comment' | null {
  const lineEnd = state.doc.lineAt(pos).to
  for (let node: SyntaxNode | null = treeTo(state, pos).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === 'FencedCode' || node.name === 'Document') return null
    // A line comment runs to the end of its line, so the caret at the end is still in it.
    if (/Comment/.test(node.name) && node.from < pos && (node.to > pos || pos === lineEnd)) return 'comment'
    if (/String|Character/.test(node.name) && node.from < pos && node.to > pos) return 'string'
  }
  return null
}

/** Whether the character at `i` is in a string or a comment, or, in prose, in code. */
function notCodeAt(state: EditorState, i: number, prose: boolean): boolean {
  for (let node: SyntaxNode | null = treeTo(state, i).resolveInner(i, 1); node; node = node.parent) {
    if (prose && /FencedCode|InlineCode/.test(node.name)) return true
    if (!prose && node.name === 'FencedCode') return false
    if (!prose && /Comment|String|Character/.test(node.name)) return true
  }
  return false
}

/**
 * What typing `key` does when Stone's rules decide it, or null to leave it to
 * CodeMirror: over selections, each is wrapped in the pair the key opens; with
 * the caret in a string or a comment, a quote the language keeps open there
 * goes in on its own.
 */
export function typePairKey(state: EditorState, key: string): TransactionSpec | null {
  const ranges = state.selection.ranges
  if (ranges.every((range) => !range.empty)) {
    const closers = ranges.map((range) => surroundWith(key, rulesAt(state, range.from)))
    if (closers.some((closer) => closer === null)) return null
    let index = 0
    const spec = state.changeByRange((range) => {
      const closer = closers[index++] as string
      return {
        changes: [
          { from: range.from, insert: key },
          { from: range.to, insert: closer }
        ],
        range: EditorSelection.range(range.anchor + key.length, range.head + key.length)
      }
    })
    return { ...spec, userEvent: 'input.type', scrollIntoView: true }
  }

  const head = state.selection.main.head
  const rules = rulesAt(state, head)
  if (!rules.brackets.includes(key) || state.sliceDoc(head, head + 1) === key) return null
  if (!staysOpen(key, stringOrComment(state, head), rules)) return null
  return { ...state.replaceSelection(key), userEvent: 'input.type', scrollIntoView: true }
}

// ---------------------------------------------------------------- Backspace

interface ClosedPair {
  from: number
  to: number
  open: string
  close: string
}

/** Pairs closed for the user, remembered while the caret stays between them, as VS Code does. */
const autoClosed = StateField.define<ClosedPair[]>({
  create: () => [],
  update: (pairs, tr) => {
    let next = pairs.map((pair) => ({ ...pair, from: tr.changes.mapPos(pair.from, -1), to: tr.changes.mapPos(pair.to, 1) }))
    if (tr.isUserEvent('input.type')) {
      tr.changes.iterChanges((fromA, toA, fromB, _toB, inserted) => {
        const typed = inserted.toString()
        if (fromA !== toA || !couldBePair(typed)) return
        const pair = autoClosedPair(typed, rulesAt(tr.state, fromB))
        if (pair) next.push({ from: fromB, to: fromB + pair.open.length, ...pair })
      })
    }
    const state = tr.state
    const head = state.selection.main.head
    next = next.filter(
      (pair) =>
        head >= pair.from + pair.open.length &&
        head <= pair.to &&
        state.sliceDoc(pair.from, pair.from + pair.open.length) === pair.open &&
        state.sliceDoc(pair.to, pair.to + pair.close.length) === pair.close
    )
    return next.length === pairs.length && next.every((pair, i) => pair === pairs[i]) ? pairs : next
  }
})

/** Backspace in an empty pair that was closed for the user takes both; any other Backspace is left alone. */
export function deletePairBackward(state: EditorState): TransactionSpec | null {
  const pairs = state.field(autoClosed, false) ?? []
  const ranges = state.selection.ranges
  const found = ranges.map((range) => (range.empty ? pairs.find((pair) => pair.from + pair.open.length === range.head && pair.to === range.head) : undefined))
  if (found.some((pair) => !pair)) return null
  let index = 0
  const spec = state.changeByRange(() => {
    const pair = found[index++] as ClosedPair
    return { changes: { from: pair.from, to: pair.to + pair.close.length }, range: EditorSelection.cursor(pair.from) }
  })
  return { ...spec, userEvent: 'delete.backward', scrollIntoView: true }
}

// ---------------------------------------------------------------- Go to Bracket

/** The text Go to Bracket looks through: a code block's code, or prose near the caret. */
function bracketRegion(state: EditorState, head: number): { from: number; to: number; prose: boolean } {
  if (state.facet(fileContext)) return { from: 0, to: state.doc.length, prose: false }
  const block = fencedCodeAt(state, head)
  if (block) {
    const body = blockBody(state, block)
    if (head >= body.from && head <= body.to) return { ...body, prose: false }
  }
  return { from: Math.max(0, head - SCAN_DISTANCE), to: Math.min(state.doc.length, head + SCAN_DISTANCE), prose: true }
}

function scanFor(state: EditorState): { text: string; at: number; offset: number; skip: (i: number) => boolean } {
  const head = state.selection.main.head
  const region = bracketRegion(state, head)
  return {
    text: state.sliceDoc(region.from, region.to),
    at: head - region.from,
    offset: region.from,
    skip: (i) => notCodeAt(state, i + region.from, region.prose)
  }
}

export function goToBracket(state: EditorState): TransactionSpec | null {
  const { text, at, offset, skip } = scanFor(state)
  const to = bracketJump(text, at, skip)
  return to === null ? null : { selection: { anchor: to + offset }, scrollIntoView: true, userEvent: 'select' }
}

export function selectToBracket(state: EditorState): TransactionSpec | null {
  const { text, at, offset, skip } = scanFor(state)
  const pair = enclosingPair(text, at, skip)
  return pair ? { selection: { anchor: pair.open + offset, head: pair.close + 1 + offset }, scrollIntoView: true, userEvent: 'select' } : null
}

/**
 * The state half of pairs in a note, or in a code file when its context is
 * given: which pairs close where, and the pairs closed for the user. The keys
 * that use them are added by `pairEditing` in `pair-keys.ts`.
 */
export function pairs(file?: PairContext): Extension {
  return [
    file ? fileContext.of(file) : [],
    autoClosed,
    Prec.highest(
      // Worked out only when the brackets are what is asked for. Indenting on input asks the language data at every
      // key, and the rules parse up to the caret: 48 ms a key at the end of a 60,000-line note (decision 656).
      EditorState.languageData.of((state, pos) => [
        {
          get closeBrackets() {
            const rules = rulesAt(state, pos)
            return { brackets: rules.brackets, before: rules.before, stringPrefixes: rules.stringPrefixes ?? [] }
          }
        }
      ])
    )
  ]
}
