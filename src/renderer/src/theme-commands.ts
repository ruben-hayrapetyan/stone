import type { CommandDef } from './commands'
import { openThemePicker } from './components/ThemePicker'
import { IconContrast } from './ui/icons'

/** VS Code's Ctrl+K Ctrl+T, through the palette Mod+K opens (decision 127). */
export const THEME_COMMANDS: CommandDef[] = [
  { id: 'choose-theme', label: 'Choose a theme…', group: 'App', icon: IconContrast, defaultKeys: ['Mod+K Mod+T'], run: () => void openThemePicker() }
]
