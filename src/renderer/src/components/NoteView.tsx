import { useEffect, useMemo, useRef, useState } from 'react'
import { readFrontmatterKey, setFrontmatterKey, yamlScalar } from '@shared/frontmatter'
import { ancestorFolders, folderDefinedBy, folderName, folderNotePath } from '@shared/folder-note'
import { previewOf } from '@shared/link-preview'
import { targetFrom } from '@shared/sections'
import { noteStem } from '@shared/file-names'
import { useStone } from '../store'
import { Editor } from '../editor/Editor'
import { activeEditor } from '../editor/insert'
import { insertPickedFiles } from '../editor/slash'
import { pickAttachments } from '../pick-attachments'
import {
  IconArrowLeft,
  IconArrowRight,
  IconChevronDown,
  IconCopy,
  IconDownload,
  IconFolder,
  IconHash,
  IconImage,
  IconMore,
  IconSmile,
  IconStar,
  IconTrash
} from '../ui/icons'
import { CoverBand, CoverPicker, IconPicker, PageIcon } from './PageDressing'
import { ContextMenu, useContextMenu, type MenuItem } from './ContextMenu'
import { HoverPreview } from './SidePanels'
import { exportNoteAs, exportNoteToPdf } from '../export-note'
import { relativeDay, toISODate } from '../lib/dates'
import { dayTitle, folderOf, noteFileName, treeLabel } from '../lib/tree-label'
import { cleanNoteName, namesInFolder, noteNameProblem, renameOutcome, takenBesides } from '../lib/note-name'
import { retrySave } from '../save-retry'
import { closeDeleted, saveAgain } from '../deleted-notes'
import { convertToUtf8 } from '../not-utf8'
import { focusPaneEditor, withPaneEditor } from '../lib/pane-focus'
import { loadSplitNote } from '../load-split-note'
import { tipWithKey } from '../shown-keys'
import { renamedHeading } from '@shared/title-heading'
import { useResolvedDark } from '../lib/theme'
import { showTag } from '../tag-actions'
import { moveNoteTo } from '../move-note'
import { composing } from '../lib/composing'
import { revealInTree } from '../tree-reveal'

function basename(relPath: string): string {
  return noteStem(relPath.split('/').pop()!)
}

const DATE_NAME_RE = /^\d{4}-\d{2}-\d{2}$/
const WEEK_NAME_RE = /^\d{4}-W\d{2}$/

export function NoteView({ relPath, paneIndex, tabId }: { relPath: string; paneIndex: number; tabId: string }) {
  const doc = useStone((s) => s.docs[relPath])
  const loaded = Boolean(doc)
  useEffect(() => {
    if (!loaded) void loadSplitNote(relPath)
  }, [loaded, relPath])
  const notes = useStone((s) => s.notes)
  const tags = useStone((s) => s.tags)
  const settings = useStone((s) => s.settings)
  const activePane = useStone((s) => s.activePane)
  const setDoc = useStone((s) => s.setDoc)
  const consumeReveal = useStone((s) => s.consumeReveal)
  const consumeFreshOpen = useStone((s) => s.consumeFreshOpen)
  const openTarget = useStone((s) => s.openTarget)
  const renameNote = useStone((s) => s.renameNote)
  const deleteNote = useStone((s) => s.deleteNote)
  const duplicateNote = useStone((s) => s.duplicateNote)
  const toggleFavorite = useStone((s) => s.toggleFavorite)
  const patchNoteMeta = useStone((s) => s.patchNoteMeta)
  const goBack = useStone((s) => s.goBack)
  const goForward = useStone((s) => s.goForward)
  // Greyed out with nowhere to go, as VS Code's are: both looked pressable in a new tab (decision 670).
  const canBack = useStone((s) => s.canGo(paneIndex, -1))
  const canForward = useStone((s) => s.canGo(paneIndex, 1))
  const setQuickOpen = useStone((s) => s.setQuickOpen)

  const [title, setTitle] = useState('')
  /**
   * The note whose name is being typed in the title. On the first render after switching notes the title
   * still holds the last note's name, which another note in the folder has, and checking it there showed the
   * alert for a moment, moving the page just as its scroll was put back (decision 195).
   */
  const [typedFor, setTypedFor] = useState<string | null>(null)
  const [picker, setPicker] = useState<'icon' | 'cover' | null>(null)
  const [hover, setHover] = useState<{ target: string; rect: DOMRect } | null>(null)
  /** True in a split too narrow for the folder trail to be worth its width. */
  const [narrow, setNarrow] = useState(false)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  /**
   * Set by Enter and Escape, which settle the title themselves. The blur that
   * follows them used to commit again: Escape's blur renamed with the text it
   * meant to discard, and Enter's renamed a second time from a path that was
   * already gone, which said the note was no longer there.
   */
  const titleSettled = useRef(false)
  const headRef = useRef<HTMLDivElement>(null)
  const { menu, open: openMenu, close: closeMenu } = useContextMenu()
  // CodeMirror keys its own base theme off a boolean, not off our CSS, so the
  // resolved theme has to reach it as a value — including when `system` flips.
  const dark = useResolvedDark()

  const note = useMemo(() => notes.find((n) => n.relPath === relPath) ?? null, [notes, relPath])

  useEffect(() => {
    setTitle(basename(relPath))
    setPicker(null)
    setHover(null)
  }, [relPath])

  /*
   * Below this a root note's "Vault root" goes and the file's name may shrink;
   * the trail drops its outer folders as it narrows, and its last in the
   * narrowest header (editor.css). The picker is the way back to anywhere the
   * trail would have led. Measured once the head is drawn: a split whose note was read after it was drawn never
   * measured it, and kept the wide head in the narrowest split (decision 672).
   */
  useEffect(() => {
    const el = headRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 560))
    observer.observe(el)
    return () => observer.disconnect()
  }, [loaded])

  if (!doc) return null

  const name = basename(relPath)
  /** Daily and weekly notes are named by date; the raw string reads as a filename. */
  const isDaily = DATE_NAME_RE.test(name)
  const isWeekly = WEEK_NAME_RE.test(name)

  // The title is a name box with the tree's rules: a name no file can hold, or one another note here has,
  // is refused with the reason, rather than changed by main to one no one typed (decision 190).
  const titleProblem =
    typedFor !== relPath || title.trim() === '' || title.trim() === name
      ? null
      : noteNameProblem(title, takenBesides(namesInFolder(notes.map((n) => n.relPath), folderOf(relPath)), name))

  /**
   * Rename the note to what the title holds, and a first heading that was exactly its old name with it, in the editor
   * so Undo takes it back (decision 512). Gives where the note went, or null when it was not renamed.
   */
  const renameFromTitle = async (): Promise<string | null> => {
    const to = await renameNote(relPath, cleanNoteName(title))
    if (to !== null && to !== relPath) {
      withPaneEditor(paneIndex, to, (view) => {
        const change = renamedHeading(view.state.doc.toString(), name, noteFileName(to))
        if (change) view.dispatch({ changes: change })
      })
    }
    return to
  }

  const commitTitle = (): void => {
    if (titleSettled.current) {
      titleSettled.current = false
      return
    }
    if (renameOutcome(title, name, titleProblem, 'leave') === 'rename') void renameFromTitle()
    else setTitle(name)
  }

  /**
   * Fetch a note's body for an `![[embed]]` in the editor.
   *
   * `![[Note#Heading]]` embeds that heading's section and `![[Note#^id]]` that
   * one block — the fragment is the whole point of writing it, and inlining
   * the entire page instead is a different note from the one asked for. A
   * fragment that matches nothing says so rather than widening to the page.
   */
  const loadEmbed = async (
    target: string
  ): Promise<{ title: string; body: string; missing?: boolean } | null> => {
    const hit = await window.stone.notes.resolveLink(targetFrom(target, relPath)).catch(() => null)
    if (!hit) return null
    const embedded = await window.stone.notes.get(hit.relPath)
    if (!embedded) return null
    // The exporter keeps a section's heading line, where it becomes a real heading; a preview drops it.
    return previewOf(embedded.content, embedded.title, target)
  }

  // Sans is the default; serif and mono are the opt-ins.
  const fontClass =
    settings?.editorFont === 'serif'
      ? 'note--serif'
      : settings?.editorFont === 'mono'
        ? 'note--mono'
        : ''

  const folder = relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : 'Vault root'
  /** Enclosing folders, outermost first. A folder note skips the folder it defines. */
  const crumbs = ancestorFolders(relPath)
  const hasNote = (crumb: string): boolean => notes.some((n) => n.relPath === folderNotePath(crumb))
  const defines = folderDefinedBy(relPath)
  const editedOn = note ? toISODate(new Date(note.mtime)) : toISODate(new Date())
  const favorited = settings?.favorites.includes(relPath) ?? false

  /*
   * Read the dressing from the live buffer rather than from the index. The
   * indexed metadata only catches up after autosave, the file watcher, and a
   * reindex, so sourcing it there made a new icon appear about a second late.
   */
  const icon = readFrontmatterKey(doc.content, 'icon')
  const cover = readFrontmatterKey(doc.content, 'cover')

  /**
   * Icon and cover live in frontmatter, so both are one surgical line edit.
   * The value is quoted on the way in: an icon of `7` or `#` is text here, but
   * bare YAML would hand the indexer a number, or a comment, or nothing.
   */
  const setKey = (key: 'icon' | 'cover', value: string | null): void => {
    setDoc(relPath, setFrontmatterKey(doc.content, key, value === null ? null : yamlScalar(value)))
    // Patch the sidebar's copy too, so the tree row updates in the same frame.
    patchNoteMeta(relPath, key === 'icon' ? { icon: value } : { cover: value })
  }

  const pageMenu: MenuItem[] = [
    {
      id: 'favorite',
      label: favorited ? 'Remove from favourites' : 'Add to favourites',
      icon: <IconStar size={13} />,
      run: () => void toggleFavorite(relPath)
    },
    {
      id: 'duplicate',
      label: 'Duplicate',
      icon: <IconCopy size={13} />,
      run: () => void duplicateNote(relPath)
    },
    { id: 'move', label: 'Move to…', icon: <IconFolder size={13} />, run: () => void moveNoteTo(relPath) },
    {
      id: 'insert-file',
      label: 'Embed an image or a PDF…',
      icon: <IconImage size={13} />,
      run: () => {
        // Through the editor when there is one, so it lands at the caret and
        // can be undone. Appending to the end is the fallback for a note that
        // is open but not focused, where there is no caret to land at.
        const view = activeEditor()
        if (view) {
          void insertPickedFiles(view)
          return
        }
        void pickAttachments().then((picked) => {
          // The text as it is once the dialog closes, which a sync may have changed while it was open.
          const content = useStone.getState().docs[relPath]?.content
          if (picked.length === 0 || content === undefined) return
          setDoc(relPath, `${content.replace(/\s*$/, '')}\n\n${picked.map((p) => p.markdown).join('\n')}\n`)
        })
      }
    },
    {
      id: 'export',
      label: 'Export as',
      icon: <IconDownload size={13} />,
      children: [
        { id: 'export-md', label: 'Markdown', run: () => void exportNoteAs(relPath, 'markdown') },
        { id: 'export-html', label: 'HTML', run: () => void exportNoteAs(relPath, 'html') },
        { id: 'export-pdf', label: 'PDF', run: () => void exportNoteToPdf(relPath) }
      ]
    },
    {
      id: 'reveal',
      label: 'Show in folder',
      icon: <IconFolder size={13} />,
      run: () => void window.stone.vault.revealInFolder(relPath)
    },
    {
      id: 'delete',
      label: 'Move to trash',
      icon: <IconTrash size={13} />,
      danger: true,
      separated: true,
      run: () => void deleteNote(relPath)
    }
  ]

  const body = (
    <>
      {cover && (
        <CoverBand
          cover={cover}
          onChange={() => setPicker(picker === 'cover' ? null : 'cover')}
          onRemove={() => setKey('cover', null)}
        />
      )}

      <div className="note__wrap">
        <div className={`page__dressing ${cover ? 'page__dressing--overlap' : ''}`}>
          {icon && (
            <button
              type="button"
              className="page__icon"
              aria-label="Change note icon"
              onClick={() => setPicker(picker === 'icon' ? null : 'icon')}
            >
              <PageIcon icon={icon} />
            </button>
          )}

          <div className="page__addrow">
            {!icon && (
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setPicker(picker === 'icon' ? null : 'icon')}
              >
                <IconSmile size={14} />
                Add icon
              </button>
            )}
            {!cover && (
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setPicker(picker === 'cover' ? null : 'cover')}
              >
                <IconImage size={14} />
                Add cover
              </button>
            )}
          </div>

          {picker === 'icon' && (
            <IconPicker
              current={icon}
              onPick={(next) => {
                setKey('icon', next)
                setPicker(null)
              }}
              onClear={() => {
                setKey('icon', null)
                setPicker(null)
              }}
              onClose={() => setPicker(null)}
            />
          )}
          {picker === 'cover' && (
            <CoverPicker
              active={cover}
              onPick={(next) => {
                setKey('cover', next)
                setPicker(null)
              }}
              onClear={() => {
                setKey('cover', null)
                setPicker(null)
              }}
              onClose={() => setPicker(null)}
            />
          )}
        </div>

        {isDaily || isWeekly ? (
          <h1 className="note__title note__title--static">
            {dayTitle(relPath) ?? name.replace('-W', ' · week ')}
          </h1>
        ) : (
          // A text area, one row that grows, so a long title wraps in a narrow split instead of being cut
          // off mid-word (decision 124). A name is one line, so line breaks pasted in become spaces.
          <textarea
            ref={titleRef}
            className="note__title"
            rows={1}
            value={title}
            placeholder="Untitled"
            aria-label="Note title"
            aria-invalid={titleProblem ? true : undefined}
            spellCheck={settings?.spellcheck ?? true}
            onChange={(e) => {
              setTitle(e.target.value.replace(/[\r\n]+/g, ' '))
              setTypedFor(relPath)
            }}
            onFocus={() => {
              titleSettled.current = false
            }}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (composing(e.nativeEvent)) return
              if (e.key === 'Enter') {
                e.preventDefault()
                const outcome = renameOutcome(title, name, titleProblem, 'enter')
                if (outcome === 'stay') return
                titleSettled.current = true
                // On into the note, as Enter at the end of a title line does.
                if (outcome === 'rename') {
                  void renameFromTitle().then(() => focusPaneEditor(paneIndex, useStone.getState().activeRelPath))
                } else {
                  setTitle(name)
                  focusPaneEditor(paneIndex, relPath)
                }
              }
              if (e.key === 'Escape') {
                titleSettled.current = true
                setTitle(name)
                titleRef.current?.blur()
              }
            }}
          />
        )}

        {titleProblem && (
          <p className="note__title-error" role="alert">
            {titleProblem}
          </p>
        )}

        <div className="note__subline">
          <span>Edited {relativeDay(editedOn)}</span>
          {note && note.words > 0 && <span>{note.words === 1 ? '1 word' : `${note.words.toLocaleString()} words`}</span>}
          {note && note.taskCount > 0 && (
            <span>
              {note.doneCount}/{note.taskCount} tasks
            </span>
          )}
          {note?.tags.map((tag) => (
            <button key={tag} type="button" className="tagchip" data-tag={tag} data-tip={`Notes tagged #${tag}`} onClick={() => showTag(tag)}>
              <IconHash size={10} />
              {tag}
            </button>
          ))}
        </div>

        <Editor
          docKey={relPath}
          tabId={tabId}
          value={doc.content}
          onChange={(next) => setDoc(relPath, next)}
          notes={notes}
          tags={tags}
          onOpenWikilink={(target, how) => void openTarget(targetFrom(target, relPath), how)}
          onSelectTag={showTag}
          loadEmbed={loadEmbed}
          attachmentsFolder={settings?.attachmentsFolder ?? 'Attachments'}
          vimMode={settings?.vimMode ?? false}
          spellcheck={settings?.spellcheck ?? true}
          wordWrap={settings?.wordWrap ?? true}
          dark={dark}
          fontSize={settings?.editorFontSize ?? 16}
          revealLine={doc.revealLine}
          revealMatch={doc.revealMatch}
          onRevealed={() => consumeReveal(relPath)}
          freshOpen={doc.freshOpen === true}
          onOpenedFresh={() => consumeFreshOpen(relPath)}
          onHoverLink={(target, rect) => setHover({ target: targetFrom(target, relPath), rect })}
          onHoverEnd={() => setHover(null)}
          readOnly={doc.notUtf8 === true}
        />
      </div>
    </>
  )

  return (
    <div className={`note ${fontClass}`} data-focused={paneIndex === activePane}>
      <div className="note__head" ref={headRef} data-narrow={narrow}>
        <div className="note__nav">
          <button
            type="button"
            className="btn btn--ghost btn--sm btn--icon"
            aria-label="Back"
            data-tip="Back"
            disabled={!canBack}
            onClick={goBack}
          >
            <IconArrowLeft size={14} />
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm btn--icon"
            aria-label="Forward"
            data-tip="Forward"
            disabled={!canForward}
            onClick={goForward}
          >
            <IconArrowRight size={14} />
          </button>
        </div>

        {/*
         * The trail back to each enclosing folder's note. Nothing about it is
         * stored in the file — it is read straight off the path, so it can
         * never disagree with where the note actually sits.
         *
         * It reads like an address bar, so it behaves like one: the folders are
         * links, and the row as a whole opens the go-to-file picker for *this*
         * pane, which is the fastest way to put something else in the split you
         * are looking at.
         */}
        <div
          className="note__crumbs"
          onClick={() => setQuickOpen(paneIndex)}
        >
          <IconFolder size={13} />
          {crumbs.length === 0 && <b>{defines ? 'Vault root' : folder}</b>}
          {/*
           * The trail gives up its outer folders first, whole, and keeps the
           * nearest one beside the file's name (decision 125). Each outer crumb's
           * `order` lays it out after the nearer ones; see editor.css.
           */}
          <span className="note__trail">
            {crumbs.slice(0, -1).map((crumb, index) => (
              <FolderCrumb key={crumb} crumb={crumb} order={crumbs.length - 1 - index} hasNote={hasNote(crumb)} />
            ))}
            <span className="note__near">
              {crumbs.length > 0 && <FolderCrumb crumb={crumbs[crumbs.length - 1]} hasNote={hasNote(crumbs.at(-1)!)} />}
              <button
                type="button"
                className="note__crumb-file"
                aria-label="Open another file in this pane"
                data-tip={tipWithKey('Open another file in this pane', 'go-to-file', settings?.keybindings ?? {})}
              >
                <span className="truncate">{treeLabel(relPath)}</span>
                <IconChevronDown size={11} />
              </button>
              {defines && <span className="note__crumb-self">folder note</span>}
            </span>
          </span>
        </div>

        <div className="note__status">
          {doc.deletedOnDisk ? (
            // The notice under the head says it too, so the narrowest head leaves it out (decision 672).
            <span className="note__unsaved note__gone">Deleted on disk</span>
          ) : doc.saveError ? (
            <>
              <span className="note__unsaved" data-tip={doc.saveError}>
                Not saved
              </span>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                aria-label="Retry saving"
                data-tip="Try saving again now"
                onClick={() => void retrySave(relPath)}
              >
                Retry
              </button>
            </>
          ) : (
            <span className="note__saved">{doc.dirty ? 'Saving' : 'Saved'}</span>
          )}
          <span
            className={`note__dot ${doc.saveError ? 'note__dot--failed' : doc.dirty ? 'note__dot--dirty' : ''}`}
          />
          <button
            type="button"
            className="btn btn--ghost btn--sm btn--icon"
            aria-label={favorited ? 'Remove from favourites' : 'Add to favourites'}
            data-tip={favorited ? 'Remove from favourites' : 'Add to favourites'}
            data-on={favorited}
            onClick={() => void toggleFavorite(relPath)}
          >
            <IconStar size={13} />
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm btn--icon"
            aria-label="More actions"
            data-tip="More actions"
            onClick={(e) => {
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
              openMenu(
                { clientX: rect.right - 220, clientY: rect.bottom + 4, preventDefault: () => {} },
                pageMenu
              )
            }}
          >
            <IconMore size={14} />
          </button>
        </div>
      </div>

      {doc.deletedOnDisk && (
        <div className="note__deleted" role="status">
          <span>
            <b>Deleted on disk.</b> Something outside Stone deleted this note. Its text is still here, and Stone won’t
            save it unless you ask.
          </span>
          <button type="button" className="btn btn--sm" onClick={() => void saveAgain(relPath)}>
            Save again
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => closeDeleted(relPath)}>
            Close
          </button>
        </div>
      )}

      {doc.notUtf8 && (
        <div className="note__notice" role="status">
          <span>
            <b>Not saved as UTF-8.</b> This note was saved in an older encoding, so Stone shows it read-only rather than
            lose its letters when it saves.
          </span>
          <button type="button" className="btn btn--sm" onClick={() => void convertToUtf8(relPath)}>
            Convert to UTF-8
          </button>
        </div>
      )}

      <div
        className="note__scroll"
        onContextMenu={(e) => {
          // Text being edited gets the native menu instead: spelling
          // suggestions and a working Cut/Paste can only come from the main
          // process, and Electron raises that menu only when nothing here
          // calls preventDefault. The page menu keeps the margins, the
          // header, and the ••• button.
          if ((e.target as HTMLElement).closest('.cm-content, input, textarea')) return
          if (window.getSelection()?.toString()) return
          openMenu(e, pageMenu)
        }}
      >
        {body}
      </div>

      {hover && (
        <HoverPreview target={hover.target} rect={hover.rect} onClose={() => setHover(null)} />
      )}
      {menu && <ContextMenu state={menu} onClose={closeMenu} />}
    </div>
  )
}

/**
 * A folder in the breadcrumb: a link to the folder's own note when it has one, else to the folder in the file tree.
 * It made the note when there was none, unasked (decision 622); a folder note is made from the folder's menu.
 */
function FolderCrumb({ crumb, order, hasNote }: { crumb: string; order?: number; hasNote: boolean }) {
  const open = (): void => {
    if (hasNote) void useStone.getState().openFolderNote(crumb)
    else revealInTree({ kind: 'reveal-folder', relPath: crumb })
  }
  return (
    <span className="note__crumb" style={order === undefined ? undefined : { order }}>
      <button
        type="button"
        className="note__crumb-link truncate"
        data-tip={hasNote ? `Open the folder note for ${crumb}` : `Show ${crumb} in the file tree`}
        onClick={(event) => {
          event.stopPropagation()
          open()
        }}
      >
        {folderName(crumb)}
      </button>
      <span className="note__crumb-sep">/</span>
    </span>
  )
}
