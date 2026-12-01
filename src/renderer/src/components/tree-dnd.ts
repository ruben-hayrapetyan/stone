import { useRef, useState, type DragEvent } from 'react'
import { useStone } from '../store'
import { currentDrag, dropMove, endDrag, startDrag, type Dragged } from '../lib/tree-drop'

/**
 * The tree's drag and drop, as in VS Code's explorer. Notes and folders drag;
 * a folder row takes a drop into itself, a note row into the folder it sits
 * in, and the empty part of the tree into the vault root. A closed folder held
 * under a drag opens, so a drop can reach inside it.
 */

// About as long as VS Code waits before opening a folder held under a drag.
const OPEN_AFTER_MS = 600

/** Still set for a note, which the database view and the editor read on a drop. */
const NOTE_TYPE = 'text/stone-note'

export interface TreeDrop {
  /** The folder lit as where a drop would land: a path, '' for the vault root, or null. */
  target: string | null
  dragProps: (dragged: Dragged) => {
    draggable: true
    onDragStart: (event: DragEvent) => void
    onDragEnd: () => void
  }
  /** For a row that takes drops into `into`; `closed` arms opening it when held over. */
  dropProps: (into: string, closed?: boolean) => {
    onDragOver: (event: DragEvent) => void
    onDragLeave: (event: DragEvent) => void
    onDrop: (event: DragEvent) => void
  }
}

export function useTreeDrop(open: (folder: string) => void): TreeDrop {
  const [target, setTarget] = useState<string | null>(null)
  const timer = useRef<number | null>(null)
  const armed = useRef<string | null>(null)

  const disarm = (): void => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    armed.current = null
  }

  const arm = (folder: string): void => {
    if (armed.current === folder) return
    disarm()
    armed.current = folder
    timer.current = window.setTimeout(() => open(folder), OPEN_AFTER_MS)
  }

  const finish = (): void => {
    endDrag()
    disarm()
    setTarget(null)
  }

  const dragProps: TreeDrop['dragProps'] = (dragged) => ({
    draggable: true,
    onDragStart: (event) => {
      // A folder row holds note rows; the innermost row being dragged is the one meant.
      event.stopPropagation()
      if (dragged.kind === 'note') event.dataTransfer.setData(NOTE_TYPE, dragged.path)
      event.dataTransfer.setData('text/plain', dragged.path)
      event.dataTransfer.effectAllowed = 'move'
      startDrag(dragged)
    },
    onDragEnd: finish
  })

  const dropProps: TreeDrop['dropProps'] = (into, closed = false) => ({
    onDragOver: (event) => {
      const dragged = currentDrag()
      if (!dragged) return
      // Taken here, so the tree around it doesn't light up the vault root instead.
      event.stopPropagation()
      if (!dropMove(dragged, into)) {
        setTarget(null)
        return
      }
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      setTarget(into)
      if (closed) arm(into)
    },
    onDragLeave: (event) => {
      // Moving onto a child of the row is not leaving it.
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
      disarm()
      setTarget(null)
    },
    onDrop: (event) => {
      const dragged = currentDrag()
      if (!dragged) return
      event.preventDefault()
      event.stopPropagation()
      finish()
      const move = dropMove(dragged, into)
      if (!move) return
      // Shown where it went, as VS Code does; a moved note is revealed by opening it.
      open(move.to)
      const { moveNote, moveFolder } = useStone.getState()
      void (move.kind === 'note' ? moveNote(move.from, move.to) : moveFolder(move.from, move.to))
    }
  })

  return { target, dragProps, dropProps }
}
