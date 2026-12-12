import type { CommandDef } from './commands'
import { useStone } from './store'
import type { TextRequest } from './store'
import { editorFor } from './editor/insert'
import { startComparing, stopComparing } from './editor/compare'
import { buildLinkIndex, resolveName } from '@shared/link-index'
import { noteStem } from '@shared/file-names'
import { IconHistory } from './ui/icons'
import { conflictCopyName } from './lib/conflict-notice'

/** The editor of the note in front, which a comparison is shown in. */
function frontEditor(): ReturnType<typeof editorFor> {
  const relPath = useStone.getState().activeRelPath
  return relPath ? editorFor(relPath) : null
}

/** Ask for a note by name until one is found or the question is dismissed. */
async function askForNote(): Promise<string | null> {
  const { notes } = useStone.getState()
  const index = buildLinkIndex(notes)
  let request: TextRequest = {
    title: 'Compare with which note?',
    placeholder: 'Note name',
    confirmLabel: 'Compare',
    options: notes.map((note) => noteStem(note.relPath))
  }
  for (;;) {
    const answer = await useStone.getState().askText(request)
    if (answer === null) return null
    const found = resolveName(index, answer)
    if (found) return found
    request = { ...request, value: answer, error: `No note is called “${answer}”.` }
  }
}

async function compareWithNote(): Promise<void> {
  const relPath = useStone.getState().activeRelPath
  if (!relPath) return
  const other = await askForNote()
  const view = editorFor(relPath)
  if (!other || !view) return
  const note = await window.stone.notes.get(other)
  if (note) startComparing(view, note.content, noteStem(other))
}

/** The note's editor, once the tab just opened for it has mounted one. */
async function mountedEditor(relPath: string): Promise<ReturnType<typeof editorFor>> {
  for (let frame = 0; frame < 60; frame++) {
    const view = editorFor(relPath)
    if (view) return view
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
  return null
}

/** Show the copy a save conflict kept beside the note, from the toast that reported it. */
export async function compareWithConflictCopy(relPath: string, backupPath: string): Promise<void> {
  await useStone.getState().openNote(relPath)
  const [view, copy] = await Promise.all([mountedEditor(relPath), window.stone.notes.get(backupPath)])
  // Compare did nothing once the copy was trashed or moved (decision 168).
  if (!copy) return useStone.getState().toast(`The copy “${conflictCopyName(backupPath)}” is gone, so there is nothing to compare.`, 'info')
  if (view) startComparing(view, copy.content, conflictCopyName(backupPath))
}

export const COMPARE_COMMANDS: CommandDef[] = [
  {
    id: 'compare-with-note',
    label: 'Compare with another note…',
    group: 'Editor',
    icon: IconHistory,
    defaultKeys: [],
    run: () => void compareWithNote()
  },
  {
    id: 'stop-comparing',
    label: 'Stop comparing',
    group: 'Editor',
    icon: IconHistory,
    defaultKeys: [],
    run: () => {
      const view = frontEditor()
      if (view) stopComparing(view)
    }
  }
]
