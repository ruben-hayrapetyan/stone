import type { CommandDef } from './commands'
import { useStone } from './store'
import { toggleActiveTabPin } from './tab-pinning'
import { toggleZen, useZen } from './zen'
import { openRecentVaults } from './components/RecentVaults'
import { toggleOpenEditors, useOpenEditors } from './components/OpenEditors'
import { focusNextRegion, focusRegion } from './region-focus'
import { IconFolder, IconLayers, IconList, IconNote, IconOutline, IconPin, IconSplit, IconSun } from './ui/icons'

/** VS Code's workbench commands that Stone lacked: split down, pinning, zen mode, recent vaults, open editors, moving between regions. */
export const APP_COMMANDS: CommandDef[] = [
  {
    id: 'split-down',
    label: 'Split the editor down',
    group: 'Editor',
    icon: IconSplit,
    defaultKeys: [],
    run: () => useStone.getState().splitPane('down')
  },
  {
    id: 'pin-tab',
    label: () => {
      const { panes, activePane } = useStone.getState()
      return panes[activePane]?.tabs[panes[activePane].active]?.pinned ? 'Unpin this tab' : 'Pin this tab'
    },
    group: 'Note',
    icon: IconPin,
    defaultKeys: [],
    run: toggleActiveTabPin
  },
  {
    id: 'zen-mode',
    label: () => (useZen.getState().on ? 'Leave zen mode' : 'Zen mode'),
    group: 'App',
    icon: IconSun,
    defaultKeys: [],
    run: toggleZen
  },
  {
    id: 'open-recent-vault',
    label: 'Open a recent vault…',
    group: 'App',
    icon: IconFolder,
    defaultKeys: ['Ctrl+R'],
    run: openRecentVaults
  },
  {
    id: 'open-editors',
    label: () => (useOpenEditors.getState().shown ? 'Hide open editors' : 'Show open editors'),
    group: 'App',
    icon: IconList,
    defaultKeys: [],
    run: toggleOpenEditors
  },
  // F6 and Shift+F6, VS Code's keys for the next and previous part of the window (decision 125).
  {
    id: 'focus-next-region',
    label: 'Focus the next part of the window',
    group: 'App',
    icon: IconLayers,
    defaultKeys: ['F6'],
    run: () => focusNextRegion(false)
  },
  {
    id: 'focus-previous-region',
    label: 'Focus the previous part of the window',
    group: 'App',
    icon: IconLayers,
    defaultKeys: ['Shift+F6'],
    run: () => focusNextRegion(true)
  },
  {
    id: 'focus-tree',
    label: 'Focus the file tree',
    group: 'App',
    icon: IconFolder,
    defaultKeys: [],
    run: () => focusRegion('tree')
  },
  {
    id: 'focus-note',
    label: 'Focus the note',
    group: 'App',
    icon: IconNote,
    defaultKeys: [],
    run: () => focusRegion('note')
  },
  {
    id: 'focus-panel',
    label: 'Focus the side panel',
    group: 'App',
    icon: IconOutline,
    defaultKeys: [],
    run: () => focusRegion('panel')
  }
]
