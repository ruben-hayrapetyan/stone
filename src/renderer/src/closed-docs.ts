import { useStone } from './store'
import { docsKept } from './lib/closed-docs'

/** Lets go of a note's text once no tab shows it and it is saved; see lib/closed-docs. */
export function followClosedDocs(): () => void {
  return useStone.subscribe((state, before) => {
    if (state.docs === before.docs && state.panes === before.panes) return
    const kept = docsKept(state.docs, state.panes)
    if (kept !== state.docs) useStone.setState({ docs: kept })
  })
}
