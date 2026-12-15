import { useEffect, useMemo, useRef } from 'react'
import { vaultFileUrl } from '@shared/attachments'
import { markdownToHtml } from '@shared/markdown-html'
import { useStone } from '../store'
import { composing } from '../lib/composing'
import { holdDraft, type Draft } from '../lib/drafts'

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
  const area = useRef<HTMLTextAreaElement>(null)
  const done = useRef(onDone)
  done.current = onDone
  const held = useRef<Draft | null>(null)
  // What is typed is held until the card is left: a key to another view and Quit take no focus from it, and the
  // words were lost (third audit, canvas-views 2).
  useEffect(() => {
    if (!editing) return
    const draft = holdDraft(() => done.current(area.current?.value ?? text))
    held.current = draft
    return () => draft.drop()
    // The text it opened with is the one to keep if the field is gone; a later one is the card's own write.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])
  const drawn = useMemo(
    () =>
      markdownToHtml(text, {
        resolveUrl: (place) => vaultFileUrl(place.path, place.byName, place.orElse),
        notePath: canvasPath ?? undefined,
        attachmentsFolder,
        keepLineBreaks: true
        // A link here is not followed, and the board is one stop for Tab, on its cards (decision 618). The text is
        // escaped, so `<a` begins a link and nothing else.
      }).html.replace(/<a\b/g, '<a tabindex="-1"'),
    [text, canvasPath, attachmentsFolder]
  )

  if (editing) {
    return (
      <textarea
        ref={area}
        className="cnode__editor"
        autoFocus
        defaultValue={text}
        onBlur={() => held.current?.write()}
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
