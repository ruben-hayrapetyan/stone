import { useEffect, useRef, useState } from 'react'
import { onTreeRequest } from '../lib/tree-requests'
import { parentFolder } from '../lib/tree-folders'

/**
 * The tree keeps the open note in sight, as VS Code's explorer does: opening a
 * note from anywhere opens the folders above it and scrolls its row into
 * view. Reveal in tree does the same from the palette and puts keyboard focus
 * on the row; Collapse all closes every folder.
 */

// Opening folders takes a render before the row exists, and a tab switch or a
// cleared search can take a couple more.
const FRAMES_TO_WAIT = 20

/** Scroll a note's row into view once it is drawn, and focus it if asked. */
function showRow(relPath: string, focus: boolean, frame = 0): void {
  const row = document.querySelector<HTMLElement>(`.sidebar__list [data-treerow][data-path="${CSS.escape(relPath)}"]`)
  if (!row) {
    if (frame < FRAMES_TO_WAIT) requestAnimationFrame(() => showRow(relPath, focus, frame + 1))
    return
  }
  row.scrollIntoView({ block: 'nearest' })
  if (focus) row.focus()
}

export function useTreeFollow({
  activeRelPath,
  reveal,
  collapseAll,
  showTree
}: {
  activeRelPath: string | null
  reveal: (folder: string) => void
  collapseAll: () => void
  /** Bring the folder tree itself on screen: its tab, with no search over it. */
  showTree: () => void
}): void {
  useEffect(() => {
    if (!activeRelPath) return
    reveal(parentFolder(activeRelPath))
    showRow(activeRelPath, false)
    // Following the note, not the folders: closing one by hand stays closed until another note opens.
  }, [activeRelPath])

  // A filtered list draws rows for the same notes, so the
  // row to focus is looked for only once the tree itself has been drawn.
  const [revealing, setRevealing] = useState<{ relPath: string } | null>(null)
  useEffect(() => {
    if (revealing) showRow(revealing.relPath, true)
  }, [revealing])

  const handlers = useRef({ reveal, collapseAll, showTree })
  handlers.current = { reveal, collapseAll, showTree }
  useEffect(() => {
    const stops = [
      onTreeRequest('collapse-all', () => handlers.current.collapseAll()),
      onTreeRequest('reveal', ({ relPath }) => {
        handlers.current.showTree()
        handlers.current.reveal(parentFolder(relPath))
        setRevealing({ relPath })
      }),
      // A folder is shown open, its notes beneath it, as a breadcrumb's folder asks.
      onTreeRequest('reveal-folder', ({ relPath }) => {
        handlers.current.showTree()
        handlers.current.reveal(relPath)
        setRevealing({ relPath })
      })
    ]
    return () => stops.forEach((stop) => stop())
  }, [])
}
