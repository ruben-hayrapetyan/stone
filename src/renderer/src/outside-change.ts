import { keepsOwnText } from './lib/open-doc'
import { useStone } from './store'

/**
 * Show a change made outside Stone in an open note, in whichever split or tab
 * holds it. Only the note in front used to follow one: a note in another
 * split kept its old text, and typing there saved over the change, which was
 * then kept only as a conflict copy (decision 131). A note holding typing not
 * yet saved keeps it, by the rule every read of a note follows; its save
 * reports the conflict.
 */
export async function reloadOpenNote(relPath: string): Promise<void> {
  const before = useStone.getState().docs[relPath]
  if (!before || before.dirty) return
  const [fresh, hash] = await Promise.all([window.stone.notes.get(relPath), window.stone.notes.hash(relPath)])
  const now = useStone.getState().docs[relPath]
  // Typing that landed during the read is newer than the copy, and putting the
  // copy over it put the editor back a few characters and the caret at the top.
  if (!fresh || !now || keepsOwnText(before, now) || fresh.content === now.content) return
  const reloaded = { ...now, content: fresh.content, hash, notUtf8: fresh.notUtf8 === true }
  useStone.setState((state) => ({ docs: { ...state.docs, [relPath]: reloaded } }))
}
