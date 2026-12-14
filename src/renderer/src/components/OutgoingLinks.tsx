import { useMemo, type ReactElement } from 'react'
import { buildLinkIndex } from '@shared/link-index'
import { outgoingLinks } from '@shared/outgoing-links'
import { treeLabel } from '../lib/tree-label'
import { useStone } from '../store'

/**
 * The notes this note links to, in the Links panel below the links to it: its command said "links to and from this
 * note", and it listed only the links to it (decision 606). A name no note has yet makes the note, as following the
 * link does.
 */
export function OutgoingLinks(): ReactElement | null {
  const notes = useStone((s) => s.notes)
  const activeRelPath = useStone((s) => s.activeRelPath)
  const openNote = useStone((s) => s.openNote)
  const openTarget = useStone((s) => s.openTarget)
  const index = useMemo(() => buildLinkIndex(notes), [notes])
  const byPath = useMemo(() => new Map(notes.map((note) => [note.relPath, note])), [notes])

  const active = activeRelPath ? byPath.get(activeRelPath) : undefined
  if (!active) return null
  const { notes: linked, missing } = outgoingLinks(active, index)
  const count = linked.length + missing.length

  return (
    <>
      <div className="panel__section eyebrow">
        {count} {count === 1 ? 'link' : 'links'} from this note
      </div>
      {count === 0 && <p className="panel__empty">This note links to no other note.</p>}
      {linked.map((relPath) => (
        <button key={relPath} type="button" className="panelrow" onClick={() => void openNote(relPath)}>
          <b className="truncate">{treeLabel(relPath)}</b>
          <span className="panelrow__sub">{byPath.get(relPath)?.excerpt}</span>
        </button>
      ))}
      {missing.map((name) => (
        <button key={name} type="button" className="panelrow" onClick={() => void openTarget(name)}>
          <b className="truncate">{name}</b>
          <span className="panelrow__sub">No note yet. Opening it makes one.</span>
        </button>
      ))}
    </>
  )
}
