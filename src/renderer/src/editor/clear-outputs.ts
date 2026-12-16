import type { EditorView } from '@codemirror/view'
import { clearRun, fenceKey, notePathFacet, runnableFences, runState } from './run-code'

/**
 * Clears the output of every code block in the note that has finished, as Jupyter's and VS Code's Clear All Outputs
 * do, and says how many it cleared (decision 689). A block still running keeps what it has printed, as its own Clear
 * waits for it to finish.
 */
export function clearOutputs(view: EditorView): number {
  const notePath = view.state.facet(notePathFacet)
  const finished = runnableFences(view.state.doc)
    .map((fence) => fenceKey(notePath, fence, view.state))
    .filter((key) => runState(key).status === 'done')
  for (const key of finished) clearRun(key)
  return finished.length
}
