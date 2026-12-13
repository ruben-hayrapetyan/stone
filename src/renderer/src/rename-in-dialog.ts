import { type TextRequest, useStone } from './store'
import { cleanNoteName, namesInFolder, noteNameProblem, takenBesides } from './lib/note-name'
import { folderOf } from './lib/tree-label'

/**
 * Ask in a dialog until the answer is one `problem` finds nothing wrong with, showing the reason under the field
 * with the answer kept; null when dismissed. A rename asked in a dialog took a taken name at once, and main gave the
 * note or folder that name with " 2" after it, without a word (decision 474).
 */
export async function askName(request: TextRequest, problem: (raw: string) => string | null): Promise<string | null> {
  let asking = request
  for (;;) {
    const answer = await useStone.getState().askText(asking)
    if (answer === null) return null
    const why = problem(answer)
    if (why === null) return answer
    asking = { ...asking, value: answer, error: why }
  }
}

/**
 * Rename a note in a dialog, for the palette when the tree is not showing, refusing a taken name as the tree's name
 * box and the note's title do (decision 44). Keeping its own name, or changing only its case, is no clash.
 */
export async function renameInDialog(relPath: string): Promise<void> {
  const current = relPath.slice(relPath.lastIndexOf('/') + 1).replace(/\.md$/i, '')
  const inFolder = namesInFolder(useStone.getState().notes.map((note) => note.relPath), folderOf(relPath))
  const taken = takenBesides(inFolder, current)
  const request = { title: 'Rename note', value: current, confirmLabel: 'Rename' }
  const answer = await askName(request, (raw) => noteNameProblem(raw, taken))
  if (answer === null || cleanNoteName(answer) === current) return
  await useStone.getState().renameNote(relPath, cleanNoteName(answer))
}
