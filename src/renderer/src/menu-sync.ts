import type { Settings } from '@shared/types'
import { buildKeymap, COMMANDS, commandLabel, keysFor } from './commands'
import { useOpenEditors } from './components/OpenEditors'
import { toAccelerator } from './lib/keys'
import { menuKey } from './lib/key-sequence'
import { appliesInFront, type InFront } from './lib/menu-applies'
import { onlyChanges, type MenuEntry } from './lib/menu-entries'
import { isDocTarget, useStone } from './store'
import { useZen } from './zen'

let keysFrom: Settings['keybindings'] | null = null
let menuKeys = new Map<string, string | undefined>()

/** Each command's one menu key. Worked out again only when the bindings change, not on every keystroke. */
function menuKeysFor(keybindings: Settings['keybindings']): Map<string, string | undefined> {
  if (keybindings !== keysFrom) {
    keysFrom = keybindings
    const table = buildKeymap(keybindings)
    menuKeys = new Map(
      COMMANDS.map((command) => {
        const chord = menuKey(command, keysFor(command, keybindings), table)
        return [command.id, chord ? toAccelerator(chord) : undefined]
      })
    )
  }
  return menuKeys
}

function inFront(): InFront {
  const { view, activeRelPath } = useStone.getState()
  return { notesView: view === 'notes', tab: activeRelPath === null ? null : isDocTarget(activeRelPath) ? 'other' : 'note' }
}

function entriesNow(): MenuEntry[] {
  const keys = menuKeysFor(useStone.getState().settings?.keybindings ?? {})
  const front = inFront()
  return COMMANDS.map((command) => ({
    id: command.id,
    label: commandLabel(command, { query: '' }),
    accelerator: keys.get(command.id),
    enabled: appliesInFront(command.id, front)
  }))
}

/**
 * Main builds the application menu from the commands, so a rebound command shows the key it answers to, and
 * a name that says what the command will do now, "Leave zen mode" or "Unpin this tab", changes when that
 * does (decision 142), as does whether it applies to what is in front (decision 634). The names read the store, zen mode and the open editors list, so a change to any of
 * them works the names out again.
 */
export function followMenu(): () => void {
  const publish = onlyChanges((entries) => window.stone.menu.publish(entries))
  const update = (): void => publish(entriesNow())
  update()
  const stops = [useStone.subscribe(update), useZen.subscribe(update), useOpenEditors.subscribe(update)]
  return () => stops.forEach((stop) => stop())
}
