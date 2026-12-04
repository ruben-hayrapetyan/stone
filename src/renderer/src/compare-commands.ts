import type { CommandDef } from './commands'
import { useStone } from './store'
import type { TextRequest } from './store'
import { editorFor } from './editor/insert'
import { startComparing, stopComparing } from './editor/compare'
import { buildLinkIndex, resolveName } from '@shared/link-index'
import { IconHistory } from './ui/icons'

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
    options: notes.map((note) => note.relPath.replace(/\.md$/, ''))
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
  if (note) startComparing(view, note.content, other.replace(/\.md$/, ''))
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
