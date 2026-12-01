import { useEffect, useRef, useState } from 'react'
import { foldersDownTo, foldersHolding } from '../lib/tree-folders'

/** Which folders of the tree are closed, kept per vault across launches. */

const COLLAPSED_KEY = 'stone.collapsedFolders'

export function useFolderCollapse(vaultPath: string | null, folderList: string[], notePaths: string[]) {
  // Scoped by vault path so a fresh window — or swapping vaults in the same
  // window — never inherits another vault's collapse state.
  const collapsedKey = `${COLLAPSED_KEY}:${vaultPath ?? 'none'}`

  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(collapsedKey)
      if (saved != null) return new Set(JSON.parse(saved) as string[])
    } catch {
      /* fall through */
    }
    return new Set()
  })

  useEffect(() => {
    localStorage.setItem(collapsedKey, JSON.stringify([...collapsed]))
  }, [collapsed, collapsedKey])

  // A vault that has never been collapsed in this window starts fully closed,
  // VS Code style, once its folder list is known. Runs once per vault: it
  // backs off the moment the user (or a prior session) has an opinion saved.
  //
  // The seeded flag lives at its own key rather than reusing `collapsedKey`'s
  // presence, because the persist effect above writes `collapsed` — still
  // empty, before folders have loaded — on the very first render, which would
  // otherwise look identical to "the user already chose collapsed once".
  const seededCollapseRef = useRef<string | null>(null)
  useEffect(() => {
    if (seededCollapseRef.current === collapsedKey) return
    if (folderList.length === 0) return
    seededCollapseRef.current = collapsedKey
    const seededFlagKey = `${collapsedKey}__seeded`
    if (localStorage.getItem(seededFlagKey) == null) {
      localStorage.setItem(seededFlagKey, '1')
      setCollapsed(new Set(folderList))
    }
  }, [folderList, collapsedKey])

  const toggle = (path: string): void => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  /** Open a folder and every folder above it, so a row inside can be seen. */
  const reveal = (folder: string): void => {
    const opened = foldersDownTo(folder)
    setCollapsed((prev) => new Set([...prev].filter((p) => !opened.includes(p))))
  }

  // Every folder the tree draws, including any the folder list hasn't caught up with yet.
  const collapseAll = (): void => setCollapsed(new Set([...folderList, ...foldersHolding(notePaths)]))

  return { collapsed, toggle, reveal, collapseAll }
}
