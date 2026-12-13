import { useStone } from './store'
import { describeError } from './lib/errors'

export interface PickedAttachment {
  relPath: string
  markdown: string
}

/** What files that could not be saved into the vault say, after a paste, a drop or a pick alike. */
export function notSavedMessage(failed: string[], total: number, lastError: unknown): string {
  return failed.length === 1
    ? `Could not save “${failed[0]}” into the vault. ${describeError(lastError)}`
    : `Could not save ${failed.length} of ${total} files into the vault.`
}

/**
 * Files picked to embed, which main copies into the attachments folder. One that could not be read stopped the whole
 * pick with no word, and one that could not be saved was left out silently; the rest are embedded now, and those left
 * out are named, as a paste or a drop names them (decision 471).
 */
export async function pickAttachments(): Promise<PickedAttachment[]> {
  const { toast } = useStone.getState()
  try {
    const { added, failed } = await window.stone.attachments.pick()
    const last = failed.at(-1)
    if (last) {
      const names = failed.map((each) => each.name)
      toast(notSavedMessage(names, added.length + failed.length, { message: last.error }), 'error')
    }
    return added
  } catch (err) {
    toast(describeError(err), 'error')
    return []
  }
}
