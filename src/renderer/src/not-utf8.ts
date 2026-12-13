import { describeError } from './lib/errors'
import { useStone } from './store'

/**
 * Rewrites a note not saved as UTF-8 as UTF-8, its letters read in the encoding it was saved in, and shows it again,
 * now editable (decision 481).
 */
export async function convertToUtf8(relPath: string): Promise<void> {
  const { toast } = useStone.getState()
  try {
    await window.stone.notes.convertToUtf8(relPath)
    const [note, hash] = await Promise.all([window.stone.notes.get(relPath), window.stone.notes.hash(relPath)])
    if (!note) return
    useStone.setState((state) => {
      const doc = state.docs[relPath]
      if (!doc) return state
      const converted = { ...doc, content: note.content, hash, dirty: false, notUtf8: note.notUtf8 === true }
      return { docs: { ...state.docs, [relPath]: converted } }
    })
    toast('Converted to UTF-8.', 'success')
  } catch (err) {
    toast(describeError(err), 'error')
  }
}
