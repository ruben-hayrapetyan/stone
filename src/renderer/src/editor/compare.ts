import { Compartment, Facet, type EditorState, type Extension } from '@codemirror/state'
import { EditorView, showPanel, type Panel } from '@codemirror/view'
import { getChunks, goToNextChunk, goToPreviousChunk, unifiedMergeView } from '@codemirror/merge'
import { lineAlignedChanges } from './compare-diff'

/**
 * Comparing a note with another text, as VS Code's diff editor does, but in
 * the note itself (PROGRESS.md decision 99): a tab in Stone holds one file, and
 * a change you keep or put back should land in the note you are reading. What
 * the other text had is shown in red where it was, what the note has instead
 * is marked, and each change has a Revert that puts that part back. A bar over
 * the note says what it is compared with, counts the changes, steps between
 * them, and ends the comparison.
 */

const slot = new Compartment()
const comparedWith = Facet.define<string, string | null>({ combine: (labels) => labels[0] ?? null })

/** Where a comparison goes in the note's editor; empty until one starts. */
export function comparisonSlot(): Extension {
  return slot.of([])
}

export function comparisonLabel(state: EditorState): string | null {
  return state.facet(comparedWith)
}

export function startComparing(view: EditorView, original: string, label: string): void {
  view.dispatch({
    effects: slot.reconfigure([
      comparedWith.of(label),
      unifiedMergeView({
        original,
        gutter: true,
        highlightChanges: true,
        syntaxHighlightDeletions: true,
        mergeControls: revertOnly,
        diffConfig: { override: lineAlignedChanges }
      }),
      showPanel.of(compareBar)
    ])
  })
}

export function stopComparing(view: EditorView): void {
  view.dispatch({ effects: slot.reconfigure([]) })
}

/** Only Revert: keeping a change is what leaving it alone already does. */
function revertOnly(type: 'reject' | 'accept', action: (event: MouseEvent) => void): HTMLElement {
  if (type === 'accept') return document.createElement('span')
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'cm-compare__revert'
  button.textContent = 'Revert'
  button.title = 'Put this part back as it was'
  button.onmousedown = action
  return button
}

function changeCount(state: EditorState): string {
  const count = getChunks(state)?.chunks.length ?? 0
  if (count === 0) return 'No changes'
  return count === 1 ? '1 change' : `${count} changes`
}

function barButton(label: string, text: string, run: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'cm-compare__button'
  button.textContent = text
  button.setAttribute('aria-label', label)
  button.title = label
  // Mouse down, not click, so the editor keeps its focus and the caret shows where it went.
  button.onmousedown = (event) => {
    event.preventDefault()
    run()
  }
  return button
}

function compareBar(view: EditorView): Panel {
  const dom = document.createElement('div')
  dom.className = 'cm-compare'
  const label = document.createElement('span')
  label.className = 'cm-compare__label'
  const count = document.createElement('span')
  count.className = 'cm-compare__count'
  const step = (command: typeof goToNextChunk): void => {
    command(view)
    view.focus()
  }
  dom.append(
    label,
    count,
    barButton('Previous change', '↑', () => step(goToPreviousChunk)),
    barButton('Next change', '↓', () => step(goToNextChunk)),
    barButton('Stop comparing', 'Done', () => stopComparing(view))
  )
  const render = (state: EditorState): void => {
    label.textContent = `Comparing with ${comparisonLabel(state) ?? ''}`
    count.textContent = changeCount(state)
  }
  render(view.state)
  return { dom, top: true, update: (update) => render(update.state) }
}
