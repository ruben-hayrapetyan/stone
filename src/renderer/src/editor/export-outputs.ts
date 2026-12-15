import type { BlockOutput } from '@shared/output-html'
import { editorFor } from './insert'
import { fenceKey, runnableFences, runState } from './run-code'

/**
 * The output shown under each block of a note open in an editor, for its export to carry: exports had none
 * (decision 663). A note open nowhere has no output to carry, since a block's output is filed under its editor's id.
 */
export function outputsShown(relPath: string): BlockOutput[] {
  const view = editorFor(relPath)
  if (!view) return []
  return runnableFences(view.state.doc).flatMap((fence) => {
    const run = runState(fenceKey(relPath, fence, view.state))
    if (run.kind !== 'run' || run.chunks.length === 0) return []
    return [{ lang: fence.info, code: fence.code, chunks: run.chunks }]
  })
}
