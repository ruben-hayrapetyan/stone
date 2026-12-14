import { describeError } from './lib/errors'
import { newTagProblem, tagChoices, tagFromAnswer } from './lib/tag-choices'
import { useStone, type TextRequest } from './store'

/**
 * Tags where they are used (PROGRESS.md decision 118): a tag clicked in a note,
 * or chosen from the palette, lists every note carrying it in the vault
 * search. The sidebar's Tags tab did this one step removed, and a tag clicked
 * in a note only said to go there.
 */

export function showTag(tag: string): void {
  const { runSearch, setView } = useStone.getState()
  void runSearch(`tag:${tag}`)
  setView('search')
}

async function askTag(title: string, confirmLabel: string): Promise<string | null> {
  return tagFromAnswer(await useStone.getState().askText({ title, placeholder: 'A tag, such as plants', confirmLabel, options: tagChoices(useStone.getState().tags) }))
}

export async function pickAndShowTag(): Promise<void> {
  const tag = await askTag('Show notes tagged', 'Show')
  if (tag) showTag(tag)
}

export async function renameTagEverywhere(): Promise<void> {
  const store = useStone.getState()
  const tag = await askTag('Rename which tag?', 'Next')
  if (!tag) return
  const next = await askNewTagName(tag)
  if (!next || next === tag) return
  try {
    const result = await window.stone.vault.renameTag(tag, next)
    await store.refreshVault()
    store.toast(`Renamed across ${result.notes} note${result.notes === 1 ? '' : 's'}.`, 'success')
  } catch (err) {
    store.toast(describeError(err), 'error')
  }
}

/** Ask for a tag's new name until it is a tag, saying why when not; null if dismissed (third audit, files-search 1). */
async function askNewTagName(tag: string): Promise<string | null> {
  let request: TextRequest = { title: `Rename #${tag} to`, value: tag, confirmLabel: 'Rename' }
  for (;;) {
    const answer = await useStone.getState().askText(request)
    if (answer === null) return null
    const problem = newTagProblem(answer)
    if (problem === null) return answer.trim().replace(/^#/, '')
    request = { ...request, value: answer, error: problem }
  }
}
