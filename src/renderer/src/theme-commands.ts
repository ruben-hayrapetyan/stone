import type { CommandDef } from './commands'
import { openThemePicker } from './components/ThemePicker'
import { IconContrast } from './ui/icons'

/** VS Code's Ctrl+K Ctrl+T would need a second key after Mod+K, which here opens the palette, so it has none. */
export const THEME_COMMANDS: CommandDef[] = [
  { id: 'choose-theme', label: 'Choose a theme…', group: 'App', icon: IconContrast, defaultKeys: [], run: () => void openThemePicker() }
]
