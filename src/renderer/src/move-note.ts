import { moveChoices, moveTarget } from './lib/move-targets'
import { useStone, type TextRequest } from './store'

/** Ask where a note goes, until the answer is a folder it can go to, then move it there. */
export async function moveNoteTo(relPath: string): Promise<void> {
  const name = relPath.split('/').pop()!.replace(/\.md$/i, '')
  const options = moveChoices(useStone.getState().folders, relPath)
  let request: TextRequest = { title: `Move “${name}” to`, placeholder: 'A folder, or a new one such as Archive/2026', confirmLabel: 'Move', options }
  for (;;) {
    const answer = await useStone.getState().askText(request)
    const target = moveTarget(answer)
    if (target === null) return
    if ('folder' in target) {
      await useStone.getState().moveNote(relPath, target.folder)
      return
    }
    request = { ...request, value: answer ?? '', error: target.error }
  }
}
