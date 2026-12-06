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
export function chordOnPlatform(chord: string, isMac: boolean): string {
  if (isMac) return chord
  // The key is everything after the last +, or the + itself in a chord such as Mod++.
  const keyAt = chord.endsWith('+') ? chord.length - 1 : chord.lastIndexOf('+') + 1
  const modifiers = chord
    .slice(0, keyAt)
    .split('+')
    .filter(Boolean)
    .map((name) => (name.toLowerCase() === 'ctrl' ? 'Mod' : name))
  return [...new Set(modifiers), chord.slice(keyAt)].join('+')
}
