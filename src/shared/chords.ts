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
