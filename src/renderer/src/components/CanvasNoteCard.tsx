import { useEffect, useState } from 'react'
import type { NoteMeta } from '@shared/types'
import { noteStem } from '@shared/file-names'
import { missingPart, previewOf } from '@shared/link-preview'
import { PageIcon } from './PageDressing'

/**
 * A canvas card for a note: its title and opening words, or, for a card of part of it, that part under
 * "Note › Part", read as a hover card reads a link to it (decision 317).
 */
export function CanvasNoteCard({ file, target, note }: { file: string; target: string | null; note: NoteMeta | undefined }) {
  const [part, setPart] = useState<{ title: string; body: string } | null>(null)

  useEffect(() => {
    setPart(null)
    if (!target || !note) return
    let live = true
    void window.stone.notes.get(file).then((full) => {
      if (!live || !full) return
      const preview = previewOf(full.content, full.title, target)
      setPart({ title: preview.title, body: preview.missing ? missingPart(target) : preview.body.slice(0, 600) })
    })
    return () => {
      live = false
    }
  }, [file, target, note?.mtime])

  return (
    <>
      <div className="cnode__title truncate">
        {note?.icon && <PageIcon icon={note.icon} />}
        {part?.title ?? note?.title ?? noteStem(file)}
      </div>
      <div className="cnode__excerpt">
        {!note ? 'This note is no longer in the vault.' : target ? (part?.body ?? '') : note.excerpt}
      </div>
    </>
  )
}
