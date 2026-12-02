/**
 * Where a clicked link opens. A plain click follows it in the tab; holding the
 * platform key opens it in a new tab, as in a browser or VS Code, and adding
 * Alt opens it in a split beside. On a Mac Ctrl-click is a right click, so
 * only ⌘ counts there; elsewhere the Windows key is not a modifier for this.
 */
export type LinkOpen = 'here' | 'tab' | 'split'

export interface ClickKeys {
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

export function linkOpenFor(keys: ClickKeys, mac: boolean): LinkOpen {
  const platformKey = mac ? keys.metaKey : keys.ctrlKey
  if (!platformKey) return 'here'
  return keys.altKey ? 'split' : 'tab'
}
