import { RangeSetBuilder } from '@codemirror/state'
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'

/**
 * Line numbers inside code blocks, counted from the block's first line as an
 * error from a run counts them (`<block 2>, line 3`); there were none, so a
 * traceback's line had to be counted by hand. The number is an attribute that
 * CSS draws, not text, so copying the code does not copy it.
 */
/** A closing fence, at the margin or in a quote (decision 664). */
const FENCE = /^[ \t]*(?:>[ \t]*)*(`{3,}|~{3,})/

function numbers(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  const { doc } = view.state
  let lastNumbered = 0
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        if (node.name !== 'FencedCode') return
        const first = doc.lineAt(node.from).number + 1
        let last = doc.lineAt(node.to).number
        if (last >= first && FENCE.test(doc.line(last).text)) last--
        const shownFrom = Math.max(first, doc.lineAt(from).number, lastNumbered + 1)
        const shownTo = Math.min(last, doc.lineAt(to).number)
        for (let n = shownFrom; n <= shownTo; n++) {
          const line = doc.line(n)
          builder.add(line.from, line.from, Decoration.line({ attributes: { 'data-code-line': String(n - first + 1) } }))
          lastNumbered = n
        }
        return false
      }
    })
  }
  return builder.finish()
}

export const codeLineNumbers = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = numbers(view)
    }
    update(update: ViewUpdate): void {
      if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
        this.decorations = numbers(update.view)
      }
    }
  },
  { decorations: (plugin) => plugin.decorations }
)
