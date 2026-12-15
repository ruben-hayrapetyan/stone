import { syntaxTree } from '@codemirror/language'
import { RangeSetBuilder, type Text } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { TAB_WIDTH, bracketDepths, indentLevels, indentWidth, leadingColumns } from '../lib/code-guides'

/**
 * Bracket pairs coloured by depth and a guide per indent, as VS Code draws
 * them, in a note's code blocks or over the whole of a code file. Colours
 * cycle through three, as VS Code's do. Each indented line also says where its
 * wrapped rows start.
 */

/** A closing fence, at the margin or in a quote (decision 664). */
const FENCE = /^[ \t]*(?:>[ \t]*)*(`{3,}|~{3,})\s*$/

interface Span {
  /** First and last line numbers of the code, 1-based as CodeMirror counts. */
  first: number
  last: number
}

function fencedSpans(view: EditorView): Span[] {
  const spans: Span[] = []
  const doc = view.state.doc
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter: (node) => {
        if (node.name !== 'FencedCode') return
        const first = doc.lineAt(node.from).number + 1
        let last = doc.lineAt(node.to).number
        if (last >= first && FENCE.test(doc.line(last).text)) last--
        if (last >= first && !spans.some((s) => s.first === first)) spans.push({ first, last })
        return false
      }
    })
  }
  return spans
}

function decorate(doc: Text, spans: Span[]): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  for (const { first, last } of spans.sort((a, b) => a.first - b.first)) {
    const lines: string[] = []
    for (let n = first; n <= last; n++) lines.push(doc.line(n).text)
    const levels = indentLevels(lines, indentWidth(lines))
    let depth = 0
    lines.forEach((text, i) => {
      const line = doc.line(first + i)
      const wrapIndent = leadingColumns(text, TAB_WIDTH)
      const style = [
        ...(levels[i] > 0 ? [`--guides: ${levels[i]}; --guide-step: ${indentWidth(lines)}ch`] : []),
        // Where the line's wrapped rows start; the line's CSS turns it into a hanging indent.
        ...(wrapIndent > 0 && text.trim() ? [`--wrap-indent: ${wrapIndent}ch`] : [])
      ]
      if (style.length) {
        builder.add(line.from, line.from, Decoration.line({ class: levels[i] > 0 ? 'cm-guided' : '', attributes: { style: style.join('; ') } }))
      }
      const result = bracketDepths(text, depth)
      depth = result.depth
      for (const mark of result.marks) {
        builder.add(line.from + mark.at, line.from + mark.at + 1, Decoration.mark({ class: `cm-bracket cm-bracket-${mark.depth % 3}` }))
      }
    })
  }
  return builder.finish()
}

function guides(spansOf: (view: EditorView) => Span[]) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = decorate(view.state.doc, spansOf(view))
      }
      update(update: ViewUpdate): void {
        if (update.docChanged || update.viewportChanged || syntaxTree(update.state) !== syntaxTree(update.startState)) {
          this.decorations = decorate(update.state.doc, spansOf(update.view))
        }
      }
    },
    { decorations: (plugin) => plugin.decorations }
  )
}

/** In a note: inside its fenced code blocks only. */
export const codeBlockGuides = guides(fencedSpans)

/** In a code file: the whole file. */
export const fileGuides = guides((view) => [{ first: 1, last: view.state.doc.lines }])
