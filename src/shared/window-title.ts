/**
 * A window's title, as the Window menu, Mission Control and ⌘` show it: the note in front, then the vault, as VS Code
 * and Obsidian title a window. Every window was "Stone", so two read the same (decision 667).
 */
export function windowTitle(note: string | null, vault: string | null): string {
  const named = [note, vault].filter((part): part is string => Boolean(part))
  return named.length > 0 ? named.join(' — ') : 'Stone'
}
