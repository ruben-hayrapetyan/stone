import type { CommandDef } from './commands'
import { pickAndShowTag, renameTagEverywhere } from './tag-actions'
import { IconHash } from './ui/icons'

export const TAG_COMMANDS: CommandDef[] = [
  { id: 'show-tag', label: 'Show notes tagged…', group: 'Navigation', icon: IconHash, defaultKeys: [], run: () => void pickAndShowTag() },
  { id: 'rename-tag', label: 'Rename a tag everywhere…', group: 'Navigation', icon: IconHash, defaultKeys: [], run: () => void renameTagEverywhere() }
]
