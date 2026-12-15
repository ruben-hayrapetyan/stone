import { useEffect, useMemo, useRef, useState } from 'react'
import { useStone } from '../store'
import { useFocusTrap } from '../lib/focus-trap'
import { notesToPick } from '../lib/note-pick'
import { IconBoard, IconBook, IconImage, IconNote } from '../ui/icons'
import { embedKind } from '@shared/attachments'
import { usePointerRows } from './use-pointer-rows'
import { composing } from '../lib/composing'

const LIMIT = 200

/**
 * The picker for a canvas's file card. It listed the first 200 notes by their
 * headings with nowhere to type, so notes headed alike looked the same and the
 * rest of a larger vault could not be reached (decision 182). It now filters as
 * quick open does and names notes as the tree does. It offers the vault's
 * pictures, PDFs and other boards too, which a card shows; it offered notes
 * alone (decision 610).
 */
export function CanvasFilePicker({
  board,
  onPick,
  onClose
}: {
  board: string | null
  onPick: (relPath: string) => void
  onClose: () => void
}) {
  const notes = useStone((s) => s.notes)
  const toast = useStone((s) => s.toast)
  const [cardFiles, setCardFiles] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const dialog = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialog, true)
  const followPointer = usePointerRows(true, setCursor)

  useEffect(() => {
    let shown = true
    window.stone.canvas.cardFiles().then(
      (files) => shown && setCardFiles(files),
      (err: Error) => toast(err.message, 'error')
    )
    return () => {
      shown = false
    }
  }, [toast])

  // A board on itself would show itself inside itself, so it is left out.
  const offered = useMemo(
    () => [...notes.map((note) => note.relPath), ...cardFiles.filter((file) => file !== board)],
    [notes, cardFiles, board]
  )
  const rows = useMemo(() => notesToPick(offered, query, LIMIT), [offered, query])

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
        aria-label="Add a file to the canvas"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <input
          className="palette__input"
          placeholder="Add a note, picture, PDF or board…"
          // Focused by the focus trap, once it has noted where the keys were to give them back (decision 632).
          data-autofocus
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
          {rows.length === 0 && <p className="palette__empty">No file matches “{query.trim()}”.</p>}
          {rows.map((row, index) => (
            <button
              key={row.relPath}
              type="button"
              className="palette__row"
              // The keys stay in the field, where the arrows, Enter and Escape work (decision 630).
              tabIndex={-1}
              data-file={row.relPath}
              data-active={index === cursor}
              onMouseMove={followPointer(index)}
              onClick={() => onPick(row.relPath)}
            >
              <span className="palette__icon">
                <FileIcon relPath={row.relPath} />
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

function FileIcon({ relPath }: { relPath: string }) {
  const kind = embedKind(relPath)
  if (kind === 'image') return <IconImage size={15} />
  if (kind === 'pdf') return <IconBook size={15} />
  return /\.canvas$/i.test(relPath) ? <IconBoard size={15} /> : <IconNote size={15} />
}
