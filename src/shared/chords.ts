/**
 * Which key presses the app's commands may take from a text field or the
 * editor. A bare key is the field's: it may be text, or a key the field uses
 * itself, such as Enter or Escape. A function key types nothing, so it can be
 * the app's in the editor too, which is where VS Code's F5 and F9 are used.
 */
export function leftToFields(chord: string): boolean {
  if (chord.includes('+')) return false
  return !/^F([1-9]|1[0-9]|2[0-4])$/.test(chord)
}

/**
 * A binding as this platform can press it. On a Mac, Ctrl and Mod (Command)
 * are two keys. Elsewhere Ctrl is Mod, so a key event never reads as Ctrl,
 * and a binding written with it, such as the terminal's Ctrl+`, could never
 * fire: there its Ctrl is read as Mod.
 */
export function chordOnPlatform(binding: string, isMac: boolean): string {
  if (isMac) return binding
  return eachKey(binding, (chord) => {
    // The key is everything after the last +, or the + itself in a chord such as Mod++.
    const keyAt = chord.endsWith('+') ? chord.length - 1 : chord.lastIndexOf('+') + 1
    const modifiers = chord
      .slice(0, keyAt)
      .split('+')
      .filter(Boolean)
      .map((name) => (name.toLowerCase() === 'ctrl' ? 'Mod' : name))
    return [...new Set(modifiers), chord.slice(keyAt)].join('+')
  })
}

/**
 * A binding is one key, or two pressed one after the other with a space between
 * them, as VS Code's `Mod+K Mod+S` (decision 127). Whatever is done to a key is
 * done to each of the two.
 */
export function eachKey(binding: string, change: (chord: string) => string): string {
  return binding.trim().split(/\s+/).map(change).join(' ')
}

/** What each punctuation key types without Shift, on the US layout bindings are written for. */
const UNSHIFTED: Record<string, string> = {
  Backquote: '`',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Equal: '=',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/'
}

/**
 * A punctuation key named by what it types without Shift, so that Ctrl+Shift+` is not read as Ctrl+Shift+~
 * (decision 151); null for any other key.
 */
export function unshiftedKey(code: string): string | null {
  return UNSHIFTED[code] ?? null
}

/**
 * The keys a binding in settings.json names. VS Code's keybindings.json writes one key as a string, and Stone read
 * every binding as a list, so a string threw while the window was drawn and Stone opened to nothing (decision 270).
 * Anything else is no binding, and the command keeps its own keys.
 */
export function boundKeys(value: unknown): string[] | null {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.filter((key): key is string => typeof key === 'string')
  return null
}
