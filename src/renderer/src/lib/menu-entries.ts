/**
 * What the menu bar shows for a command: its name as it stands, its key when it has one key only, and whether it
 * applies to what is in front (decision 634).
 */
export interface MenuEntry {
  id: string
  label: string
  accelerator?: string
  enabled: boolean
}

/** Whether two lists would build the same menu. */
export function sameEntries(a: readonly MenuEntry[], b: readonly MenuEntry[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (entry, i) =>
        entry.id === b[i].id &&
        entry.label === b[i].label &&
        entry.accelerator === b[i].accelerator &&
        entry.enabled === b[i].enabled
    )
  )
}

/**
 * Hand entries on only when they differ from the last ones handed on. The names are worked out again on
 * every change to the app's state, keystrokes included, and each send rebuilds the whole menu.
 */
export function onlyChanges(send: (entries: MenuEntry[]) => void): (entries: MenuEntry[]) => void {
  let last: readonly MenuEntry[] | null = null
  return (entries) => {
    if (last !== null && sameEntries(last, entries)) return
    last = entries
    send(entries)
  }
}
