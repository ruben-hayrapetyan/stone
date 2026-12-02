/**
 * Whether the next Tab leaves the editor instead of indenting.
 *
 * Tab indents, so Escape is the way out of the editor by keyboard: it releases
 * the Tab that follows it. The release used to wait for the next Tab however
 * much later it came, so a Tab pressed to indent, sentences after an Escape,
 * moved focus out instead and the typing after it went nowhere. Now any other
 * key ends it. Tab itself is left alone here: its handler uses the release.
 */
const MODIFIERS = new Set(['Shift', 'Meta', 'Control', 'Alt', 'AltGraph', 'CapsLock'])

export function armedAfter(armed: boolean, key: string): boolean {
  if (key === 'Escape') return true
  if (key === 'Tab' || MODIFIERS.has(key)) return armed
  return false
}
