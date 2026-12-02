import type { CommandDef } from './commands'
import { useStone } from './store'
import { toggleActiveTabPin } from './tab-pinning'
import { toggleZen, useZen } from './zen'
import { openRecentVaults } from './components/RecentVaults'
import { toggleOpenEditors, useOpenEditors } from './components/OpenEditors'
import { IconFolder, IconList, IconPin, IconSplit, IconSun } from './ui/icons'

/** VS Code's workbench commands that Stone lacked: split down, pinning, zen mode, recent vaults, open editors. */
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
  }
]
