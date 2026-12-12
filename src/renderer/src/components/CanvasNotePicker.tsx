import { useEffect, useMemo, useRef, useState } from 'react'
import { useStone } from '../store'
import { useFocusTrap } from '../lib/focus-trap'
import { notesToPick } from '../lib/note-pick'
import { IconNote } from '../ui/icons'
import { usePointerRows } from './use-pointer-rows'
import { composing } from '../lib/composing'

const LIMIT = 200

/**
 * The picker for a canvas's note card. It listed the first 200 notes by their
 * headings with nowhere to type, so notes headed alike looked the same and the
 * rest of a larger vault could not be reached (decision 182). It now filters as
 * quick open does and names notes as the tree does.
 */
export function CanvasNotePicker({ onPick, onClose }: { onPick: (relPath: string) => void; onClose: () => void }) {
  const notes = useStone((s) => s.notes)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const dialog = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialog, true)
  const followPointer = usePointerRows(true, setCursor)

  const rows = useMemo(() => notesToPick(notes.map((note) => note.relPath), query, LIMIT), [notes, query])

  useEffect(() => setCursor(0), [query])

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  return (
    <div className="overlay overlay--center" onMouseDown={onClose} role="presentation">
      <div
        className="palette"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Add a note to the canvas"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <input
          className="palette__input"
          placeholder="Add a note to the canvas…"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (composing(e.nativeEvent)) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setCursor((c) => Math.min(c + 1, rows.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setCursor((c) => Math.max(c - 1, 0))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              const row = rows[cursor]
              if (row) onPick(row.relPath)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              onClose()
            }
          }}
        />
        <div className="palette__list" ref={listRef}>
          {rows.length === 0 && <p className="palette__empty">No note matches “{query.trim()}”.</p>}
          {rows.map((row, index) => (
            <button
              key={row.relPath}
              type="button"
              className="palette__row"
              data-active={index === cursor}
              onMouseMove={followPointer(index)}
              onClick={() => onPick(row.relPath)}
            >
              <span className="palette__icon">
                <IconNote size={15} />
              </span>
              <span className="palette__label truncate">
                {row.name}
                <span className="palette__sub palette__sub--beside">{row.folder || 'Vault root'}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
