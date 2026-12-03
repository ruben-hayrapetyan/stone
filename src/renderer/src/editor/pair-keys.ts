import { Prec, type EditorState, type Extension, type TransactionSpec } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import type { PairContext } from '@shared/pairs'
import { deletePairBackward, goToBracket, pairs, selectToBracket, typePairKey } from './pairs'

/**
 * The keys for pairs, on top of the state in `pairs.ts`: typed characters go
 * through `typePairKey` before CodeMirror's own closing, Backspace through
 * `deletePairBackward`, and Shift-Mod-\\ goes to the bracket. Use it with
 * `closeBrackets()` and in place of `closeBracketsKeymap`.
 */

const run =
  (command: (state: EditorState) => TransactionSpec | null) =>
  (view: EditorView): boolean => {
    const spec = command(view.state)
    if (spec) view.dispatch(spec)
    return spec !== null
  }

export const goToBracketCommand = run(goToBracket)
export const selectToBracketCommand = run(selectToBracket)

export function pairEditing(file?: PairContext): Extension {
  return [
    pairs(file),
    Prec.highest(
      EditorView.inputHandler.of((view, from, to, text) => {
        const main = view.state.selection.main
        if (view.composing || text.length !== 1 || from !== main.from || to !== main.to) return false
        return run((state) => typePairKey(state, text))(view)
      })
    ),
    Prec.high(
      keymap.of([
        { key: 'Backspace', run: run(deletePairBackward) },
        { key: 'Shift-Mod-\\', run: goToBracketCommand }
      ])
    )
  ]
}
