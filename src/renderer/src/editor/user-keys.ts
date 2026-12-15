import type { KeyBinding } from '@codemirror/view'
import { chordOnPlatform } from '@shared/chords'
import type { Settings } from '@shared/types'
import { editorGivesUp } from '../lib/editor-key-owner'
import { IS_MAC, normaliseChord } from '../lib/keys'
import { useStone } from '../store'

/**
 * The keys the note's editor answers itself, each with the command Settings › Keyboard lists it under, so they can be
 * found, warned of and given away there (decision 638). `cm` is the key as the editor writes it, `key` as the app
 * does; `on` is the one system the editor binds it on. A table cell's keys are answered in the cell, not here, and
 * are not listed yet.
 */
export const EDITOR_OWN_KEYS: readonly { cm: string; key: string; command: string; on?: 'mac' | 'other' }[] = [
  { cm: 'Mod-f', key: 'Mod+F', command: 'find' },
  { cm: 'Mod-Alt-f', key: 'Mod+Alt+F', command: 'replace' },
  { cm: 'Mod-h', key: 'Mod+H', command: 'replace', on: 'other' },
  { cm: 'Mod-b', key: 'Mod+B', command: 'bold' },
  { cm: 'Mod-i', key: 'Mod+I', command: 'italic' },
  { cm: 'Mod-u', key: 'Mod+U', command: 'underline' },
  { cm: 'Mod-Shift-m', key: 'Mod+Shift+M', command: 'highlight' },
  { cm: 'Mod-`', key: 'Mod+`', command: 'inline-code', on: 'mac' },
  { cm: 'Mod-Shift-e', key: 'Mod+Shift+E', command: 'insert-math' },
  { cm: 'Mod-Enter', key: 'Mod+Enter', command: 'toggle-task' },
  { cm: 'Mod-Shift-h', key: 'Mod+Shift+H', command: 'fold-section' },
  { cm: 'Mod-Shift-8', key: 'Mod+Shift+8', command: 'bullet-list' },
  { cm: 'Mod-l', key: 'Mod+L', command: 'select-line' },
  { cm: 'Mod-d', key: 'Mod+D', command: 'add-next-match' },
  { cm: 'F12', key: 'F12', command: 'go-to-definition' },
  { cm: 'Shift-F12', key: 'Shift+F12', command: 'find-references' },
  { cm: 'F2', key: 'F2', command: 'rename-symbol' },
  { cm: 'Mod-.', key: 'Mod+.', command: 'quick-fix' }
]

/** The keys the editor answers for a command on this system, as the app writes them. */
export function ownKeysOf(commandId: string): string[] {
  const here = (own: (typeof EDITOR_OWN_KEYS)[number]): boolean => own.on === undefined || (own.on === 'mac') === IS_MAC
  return EDITOR_OWN_KEYS.filter((own) => own.command === commandId && here(own)).map((own) => own.key)
}

let normalisedFrom: Settings['keybindings'] | null = null
let normalised: Record<string, string[]> = {}

/** The user's bindings spelled as the app spells keys, worked out again only when they change. */
function userKeys(): Record<string, string[]> {
  const keybindings = useStone.getState().settings?.keybindings ?? {}
  if (keybindings !== normalisedFrom) {
    normalisedFrom = keybindings
    normalised = Object.fromEntries(
      Object.entries(keybindings).map(([id, keys]) => [
        id,
        (Array.isArray(keys) ? keys : []).map((binding) => normaliseChord(chordOnPlatform(String(binding), IS_MAC)))
      ])
    )
  }
  return normalised
}

/**
 * The editor's bindings with each of its own keys given up once the user gave the key to another command or gave its
 * command other keys, so the app's keys take it, as VS Code lets a user's binding win (decision 638).
 */
export function yieldingToUser(bindings: readonly KeyBinding[]): KeyBinding[] {
  return bindings.map((binding) => {
    const own = EDITOR_OWN_KEYS.find((entry) => entry.cm === binding.key)
    const run = binding.run
    if (!own || !run) return binding
    // Not stopped when given up: the key has to reach the app's own handler.
    const kept = (): boolean => !editorGivesUp(own.key, own.command, userKeys())
    return { ...binding, preventDefault: false, run: (view) => kept() && run(view) }
  })
}
