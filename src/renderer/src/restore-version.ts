import { useStone } from './store'

/**
 * Put an earlier version of the open note back. Typing not yet saved is
 * written first, so the restore keeps it among the versions; then the restored
 * text replaces what the editor holds, as asked. Loaded as an opened note, it
 * was kept out by that typing, which was then saved over it (decision 129).
 */
export async function restoreVersion(relPath: string, restore: () => Promise<{ hash: string }>): Promise<void> {
  if (useStone.getState().docs[relPath]?.dirty) await useStone.getState().saveDoc(relPath)
  if (useStone.getState().docs[relPath]?.saveError) throw new Error("The note's latest changes could not be saved, so the earlier version was not restored.")
  const { hash } = await restore()
  const note = await window.stone.notes.get(relPath)
  if (!note) return
  useStone.setState((state) => {
    const open = state.docs[relPath]
    if (!open) return state
    return { docs: { ...state.docs, [relPath]: { ...open, content: note.content, hash, dirty: false, saveError: null } } }
  })
}
