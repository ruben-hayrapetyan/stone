import { useEffect, useState } from 'react'
import type { TrashEntry, TrashPreview } from '@shared/types'
import { contentsText } from '@shared/folder-contents'
import { useStone } from '../store'
import { relativeDay, toISODate } from '../lib/dates'
import { sizeText } from '../lib/size-text'
import { IconRestore, IconTrash } from '../ui/icons'

/**
 * The trash.
 *
 * Deletes have always gone to `.trash` inside the vault rather than to
 * `unlink`, but until now the only way to see what was in there was a file
 * manager. Restore puts a note back where it came from, using the origin
 * recorded alongside it. A clicked row shows what it holds, so a note can be
 * read before it is brought back (decision 122).
 */
export function TrashView() {
  const trash = useStone((s) => s.trash)
  const loadTrash = useStone((s) => s.loadTrash)
  const restore = useStone((s) => s.restoreFromTrash)
  const empty = useStone((s) => s.emptyTrash)
  const setView = useStone((s) => s.setView)
  const [confirming, setConfirming] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    void loadTrash()
  }, [loadTrash])

  // Escape leaves, as it leaves every other view laid over the notes; a pending "Empty trash" is cancelled first.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented || useStone.getState().modalOpen()) return
      event.preventDefault()
      if (confirming) setConfirming(false)
      else setView('notes')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirming, setView])

  const shown = trash.find((entry) => entry.relPath === selected) ?? null

  return (
    <div className="tasks">
      <div className="tasks__main">
        <div className="tasks__head">
          <h1 className="tasks__title">Trash</h1>
          <span className="cal__year">
            {/* An entry is a note or a folder: "1 note" headed a list of one folder. */}
            {trash.length} item{trash.length === 1 ? '' : 's'}
          </span>
          <div className="cal__tools">
            {confirming ? (
              <>
                <span className="searchview__warn">This cannot be undone.</span>
                <button
                  type="button"
                  className="btn btn--danger btn--sm"
                  onClick={() => {
                    void empty()
                    setConfirming(false)
                  }}
                >
                  Delete them all
                </button>
                <button type="button" className="btn btn--sm" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn--sm"
                disabled={trash.length === 0}
                onClick={() => setConfirming(true)}
              >
                <IconTrash size={13} />
                Empty trash
              </button>
            )}
          </div>
        </div>

        <div className="trash__body">
          <div className="tasks__list">
            {trash.length === 0 && (
              <div className="empty">
                <div className="empty__inner">
                  <p className="empty__title">The trash is empty</p>
                  <p className="empty__body">
                    Deleted notes are moved to <code>.trash</code> inside the vault, so they stay
                    recoverable from any device the folder syncs to.
                  </p>
                </div>
              </div>
            )}

            {trash.map((entry) => (
              <TrashRow
                key={entry.relPath}
                entry={entry}
                selected={entry.relPath === selected}
                onSelect={() => setSelected(entry.relPath)}
                onRestore={() => void restore(entry.relPath)}
              />
            ))}
          </div>

          {shown && <Preview entry={shown} />}
        </div>
      </div>
    </div>
  )
}

function TrashRow({
  entry,
  selected,
  onSelect,
  onRestore
}: {
  entry: TrashEntry
  selected: boolean
  onSelect: () => void
  onRestore: () => void
}) {
  return (
    <div className="trashrow" aria-selected={selected} onClick={onSelect}>
      <div className="trashrow__main">
        <b className="truncate">{entry.title}</b>
        {entry.from !== null && <div className="trashrow__from truncate">{entry.from || 'Vault root'}</div>}
        <span>
          {entry.kind === 'folder' && `folder · ${contentsText(entry)} · `}
          deleted {relativeDay(toISODate(new Date(entry.deletedAt)))} · {sizeText(entry.size)}
        </span>
      </div>
      <button
        type="button"
        className="btn btn--sm"
        onClick={(event) => {
          event.stopPropagation()
          onRestore()
        }}
      >
        <IconRestore size={12} />
        Restore
      </button>
    </div>
  )
}

function Preview({ entry }: { entry: TrashEntry }) {
  const [preview, setPreview] = useState<TrashPreview | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    setPreview(null)
    setProblem(null)
    window.stone.trash.preview(entry.relPath).then(
      (found) => current && setPreview(found),
      (error: Error) => current && setProblem(error.message)
    )
    return () => {
      current = false
    }
  }, [entry.relPath])

  return (
    <aside className="trash__preview" aria-label={`What “${entry.title}” holds`}>
      {problem && <p className="trash__problem">{problem}</p>}
      {preview?.kind === 'note' && <pre className="trash__text">{preview.text}</pre>}
      {preview?.kind === 'folder' && (
        <ul className="trash__notes">
          {preview.files.map((file) => (
            <li key={file}>{file.replace(/\.md$/i, '')}</li>
          ))}
        </ul>
      )}
    </aside>
  )
}
