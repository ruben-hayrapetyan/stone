import { useMemo } from 'react'
import { vaultFileUrl } from '@shared/attachments'
import { markdownToHtml } from '@shared/markdown-html'
import { useStone } from '../store'
import { composing } from '../lib/composing'

/**
 * A canvas text card: its markdown drawn, as Obsidian draws it, or its source while it is edited (decision 510). It
 * is drawn as print and export draw a note, so what the card holds as HTML is text, as in a note.
 */
export function CanvasTextCard({
  text,
  editing,
  canvasPath,
  onDone
}: {
  text: string
  editing: boolean
  /** The canvas the card is on, whose folder a picture's path is read from. */
  canvasPath: string | null
  onDone: (text: string) => void
}) {
  const attachmentsFolder = useStone((s) => s.settings?.attachmentsFolder ?? 'Attachments')
  const drawn = useMemo(
    () =>
      markdownToHtml(text, {
        resolveUrl: (place) => vaultFileUrl(place.path, place.byName, place.orElse),
        notePath: canvasPath ?? undefined,
        attachmentsFolder,
        keepLineBreaks: true
      }).html,
    [text, canvasPath, attachmentsFolder]
  )

  if (editing) {
    return (
      <textarea
        className="cnode__editor"
        autoFocus
        defaultValue={text}
        onBlur={(e) => onDone(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !composing(e.nativeEvent)) e.currentTarget.blur()
        }}
      />
    )
  }
  if (!text) {
    return (
      <div className="cnode__text">
        <span className="cnode__hint">Double-click to write</span>
      </div>
    )
  }
  return (
    <div
      className="cnode__text cnode__markdown"
      // A link's click would take the whole window to the page; a card is moved and opened by the card, as a web
      // page's card is (decision 322).
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a')) e.preventDefault()
      }}
      dangerouslySetInnerHTML={{ __html: drawn }}
    />
  )
}
