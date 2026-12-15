import type { Settings } from '@shared/types'
import { buildKeymap, COMMANDS_BY_ID, keysFor, type CommandDef } from './commands'
import { formatChord } from './lib/keys'
import { keysThatRun, type Bindings } from './lib/key-sequence'

let tableFrom: Settings['keybindings'] | null = null
let table: Bindings<CommandDef> | null = null

/** What every key runs, worked out again only when the bindings change. */
function tableFor(keybindings: Settings['keybindings']): Bindings<CommandDef> {
  if (!table || keybindings !== tableFrom) {
    tableFrom = keybindings
    table = buildKeymap(keybindings)
  }
  return table
}

/**
 * The keys shown against a command in the palette, the start page, a tip or a menu: the ones that still run it. A
 * key given to another command was shown against both, as ⌘P against Go to a file once it opened the trash (675).
 */
export function keysShown(command: CommandDef, keybindings: Settings['keybindings']): string[] {
  return keysThatRun(command, keysFor(command, keybindings), tableFor(keybindings))
}

/** A tip with the key that runs a command after it, or the tip alone when no key does. */
export function tipWithKey(tip: string, commandId: string, keybindings: Settings['keybindings']): string {
  const command = COMMANDS_BY_ID.get(commandId)
  const [chord] = command ? keysShown(command, keybindings) : []
  return chord ? `${tip} (${formatChord(chord)})` : tip
}
