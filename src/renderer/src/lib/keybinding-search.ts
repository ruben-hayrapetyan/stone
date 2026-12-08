/**
 * Finding a command in the shortcut list by its keys as well as its name, and
 * naming the command a chord clashes with (decision 122). The filter matched
 * names only, and a clash said "another command" without saying which.
 */

/** The names people give the modifier keys. Ctrl and Command are one here: a search should find either. */
const KEY_NAMES: Record<string, string> = {
  mod: 'mod', cmd: 'mod', command: 'mod', ctrl: 'mod', control: 'mod', '⌘': 'mod', '⌃': 'mod',
  alt: 'alt', option: 'alt', opt: 'alt', '⌥': 'alt',
  shift: 'shift', '⇧': 'shift',
  '+': 'plus'
}

const named = (key: string): string => KEY_NAMES[key] ?? key

/** A stored binding such as `Mod+Shift+F`, `Mod++` or the pair `Mod+K Mod+S`, as a set of key names. */
function chordKeys(binding: string): string[] {
  return binding.split(' ').flatMap((chord) => {
    const keyAt = chord.endsWith('+') ? chord.length - 1 : chord.lastIndexOf('+') + 1
    return [...chord.slice(0, keyAt).split('+').filter(Boolean), chord.slice(keyAt)].map((key) => named(key.toLowerCase()))
  })
}

/** What was typed, as key names: symbols, words, and spaces, + or - between them. */
function typedKeys(query: string): string[] {
  return query
    .replace(/[⌘⌃⌥⇧]/g, (symbol) => ` ${symbol} `)
    .replace(/\+(?=\+|$)/, ' plus')
    .split(/[\s+]+/)
    .flatMap((word) => word.split(/(?<=[a-z])-(?=\S)/))
    .filter(Boolean)
    .map(named)
}

export function bindingMatches(query: string, label: string, chords: string[]): boolean {
  const typed = query.trim().toLowerCase()
  if (typed === '' || label.toLowerCase().includes(typed)) return true
  const keys = typedKeys(typed)
  return chords.some((chord) => {
    const held = chordKeys(chord)
    return keys.every((key) => held.includes(key))
  })
}

/** What to say under a command whose chord other commands also have, or null when none do. */
export function clashText(others: string[]): string | null {
  if (others.length === 0) return null
  const rest = others.length === 2 ? ` and “${others[1]}”` : others.length > 2 ? ` and ${others.length - 1} others` : ''
  return `Also bound to “${others[0]}”${rest}. Only one of them will run.`
}
