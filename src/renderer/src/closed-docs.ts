import { useStone } from './store'
import { docsKept } from './lib/closed-docs'

/**
 * Lets go of a note's text once no tab shows it and it is saved; see lib/closed-docs.
 *
 * A moment after the tab closes, not as it closes: the editor is torn down after the store changes, and a table cell
 * still holding typing writes it into the note's text as it goes (third audit, editor 1). Let go first, the note had
 * no text to take it, and ⌘W lost what was typed in the cell (decision 698).
 */
export function followClosedDocs(): () => void {
  let pending: ReturnType<typeof setTimeout> | null = null
  const letGo = (): void => {
    pending = null
    const { docs, panes } = useStone.getState()
    const kept = docsKept(docs, panes)
    if (kept !== docs) useStone.setState({ docs: kept })
  }
  const off = useStone.subscribe((state, before) => {
    if (pending !== null || (state.docs === before.docs && state.panes === before.panes)) return
    if (docsKept(state.docs, state.panes) !== state.docs) pending = setTimeout(letGo, 0)
  })
  return () => {
    off()
    if (pending !== null) clearTimeout(pending)
  }
}
