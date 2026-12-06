import type { CommandDef } from './commands'
import type { SidePanel } from './lib/side-panels'
import { useStone } from './store'
import { IconComment, IconGraph, IconHistory, IconLink, IconRelation } from './ui/icons'

/** Side panels the palette could not reach, which only a click on their icon opened (decision 119). */
function showPanel(panel: SidePanel): void {
  const { setView, setSidePanel } = useStone.getState()
  setView('notes')
  setSidePanel(panel)
}

export const PANEL_COMMANDS: CommandDef[] = [
  { id: 'show-links', label: 'Show links to and from this note', group: 'Note', icon: IconLink, defaultKeys: [], run: () => showPanel('backlinks') },
  { id: 'show-relations', label: 'Show this note’s relations', group: 'Note', icon: IconRelation, defaultKeys: [], run: () => showPanel('relations') },
  { id: 'show-comments', label: 'Show comments on this note', group: 'Note', icon: IconComment, defaultKeys: [], run: () => showPanel('comments') },
  { id: 'show-local-graph', label: 'Show the local graph', group: 'Note', icon: IconGraph, defaultKeys: [], run: () => showPanel('localgraph') },
  { id: 'show-versions', label: 'Show earlier versions of this note', group: 'Note', icon: IconHistory, defaultKeys: [], run: () => showPanel('history') }
]
