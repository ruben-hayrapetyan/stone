/**
 * What a tab says besides its name (decision 124). Two notes with one name had
 * identical tabs; now each says where it sits, as far up its folders as it
 * takes to tell them apart and no further, as VS Code's tabs do. Tabs across
 * every split count, since a split beside you is as easy to mix up as a tab.
 */

export const VAULT_ROOT = 'Vault root'

export interface NamedTab {
  /** The note's path in the vault, or a document's full path. */
  path: string
  name: string
}

const foldersOf = (path: string): string[] => {
  const cut = path.lastIndexOf('/')
  return cut < 0 ? [] : path.slice(0, cut).split('/')
}

const lastFolders = (folders: string[], count: number): string => folders.slice(-count).join('/')

/** The shortest end of a file's folder that none of its namesakes' folders end in the same way. */
function telling(folders: string[], others: string[][]): string {
  for (let count = 1; count < folders.length; count++) {
    const candidate = lastFolders(folders, count)
    if (others.every((other) => lastFolders(other, count) !== candidate)) return candidate
  }
  return folders.length === 0 ? VAULT_ROOT : folders.join('/')
}

/** For each tab whose name another file's tab shares, where it sits; tabs with a name of their own are left out. */
export function tabFolders(tabs: readonly NamedTab[]): Map<string, string> {
  const byName = new Map<string, Set<string>>()
  for (const tab of tabs) byName.set(tab.name, (byName.get(tab.name) ?? new Set()).add(tab.path))
  const found = new Map<string, string>()
  for (const paths of byName.values()) {
    if (paths.size < 2) continue
    for (const path of paths) {
      const others = [...paths].filter((other) => other !== path).map(foldersOf)
      found.set(path, telling(foldersOf(path), others))
    }
  }
  return found
}

/** What a screen reader says for a tab: its name, where it sits when that matters, and its state. */
export function tabAccessibleName(tab: { name: string; folder?: string; dirty?: boolean; preview?: boolean; pinned?: boolean }): string {
  const parts = [tab.name]
  if (tab.folder) parts.push(tab.folder)
  if (tab.dirty) parts.push('unsaved')
  if (tab.preview) parts.push('preview')
  if (tab.pinned) parts.push('pinned')
  return parts.join(', ')
}
