import type { CommandDef } from './commands'
import { isDocTarget, useStone } from './store'
import { newTerminal, toggleTerminal } from './terminal-state'
import { IconPlus, IconTerminal } from './ui/icons'

/** The note in front, when there is one, for opening a terminal in its folder. */
function notePath(): string | null {
  const { activeRelPath } = useStone.getState()
  return activeRelPath && !isDocTarget(activeRelPath) ? activeRelPath : null
}

/** VS Code's keys: Ctrl+` shows and hides the panel and Ctrl+Shift+` opens another terminal, on a Mac too. */
export const TERMINAL_COMMANDS: CommandDef[] = [
  { id: 'toggle-terminal', label: 'Show or hide the terminal', group: 'App', icon: IconTerminal, defaultKeys: ['Ctrl+`'], run: toggleTerminal },
  { id: 'new-terminal', label: 'New terminal', group: 'App', icon: IconPlus, defaultKeys: ['Ctrl+Shift+`'], run: () => void newTerminal(null) },
  {
    id: 'new-terminal-in-note-folder',
    label: 'New terminal in this note’s folder',
    group: 'App',
    icon: IconTerminal,
    defaultKeys: [],
    run: () => void newTerminal(notePath())
  }
]
