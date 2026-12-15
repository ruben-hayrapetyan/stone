import { useEffect, useMemo, useRef, useState } from 'react'
import { docTarget, isDocTarget, useStone } from '../store'
import { editorFor } from '../editor/insert'
import { fuzzyWords, highlight } from '../lib/fuzzy'
import { folderOf, treeLabel } from '../lib/tree-label'
import { headingsOf, matchHeadings, matchVaultHeadings, parseQuickQuery } from '../lib/quick-query'
import { byRecent } from '../lib/recent-list'
import { recentNotes, rememberOpenedNotes } from '../recents'
import { takeInitialQuery } from '../quick-open-request'
import { IconBoard, IconBraces, IconFolder, IconHash, IconNote } from '../ui/icons'
import { showBoard } from '../open-board'
import { useFocusTrap } from '../lib/focus-trap'
import { isTextFile } from '@shared/text-files'
import { openVaultFile } from '../open-file'
import { useOnePicker } from '../lib/one-picker'
import { focusPaneEditor, focusPaneEditorAt } from '../lib/pane-focus'
import { usePointerRows } from './use-pointer-rows'
import { composing } from '../lib/composing'

/**
 * Go to file.
 *
 * The command palette answers "what do I want to do"; this answers "which
 * file", which is a different question asked far more often and deserves not
 * to be filtered through a list of commands first. It opens from the path bar
 * at the top of a pane — the row that reads like a URL, so it behaves like one
 * — and whatever it opens lands in *that* pane, not wherever focus happens to
 * be.
 *
 * As in VS Code, `@` lists the headings of the note in front, `#` finds a
 * heading in any note, and `:` goes to a line of the note in front; with
 * nothing typed the notes opened last come first.
 */

interface Row {
  key: string
  /** The name shown big, with the matched letters marked. */
  name: string
  ranges: [number, number][]
  /** Where it lives, shown small. */
  where: string
  icon: 'note' | 'doc' | 'heading' | 'file' | 'board'
  open: (mode: Mode) => void
}

type Mode = 'here' | 'tab' | 'split'

const LIMIT = 40

function toastBoardsView(mode: 'tab' | 'split'): void {
  const asked = mode === 'split' ? 'a split' : 'a new tab'
  useStone.getState().toast(`A board opens in the boards view, not in ${asked}.`, 'info')
}

function emptyText(query: string, noteInFront: boolean): string {
  const parsed = parseQuickQuery(query)
  if (parsed.kind === 'symbol') return parsed.text ? `No heading in the vault matches “${parsed.text}”.` : 'Type part of a heading.'
  if (parsed.kind !== 'files' && !noteInFront) return 'Open a note first.'
  if (parsed.kind === 'line') return 'Type a line number.'
  if (parsed.kind === 'heading') return parsed.text ? `No heading matches “${parsed.text}”.` : 'This note has no headings.'
  return parsed.text ? `Nothing matches “${parsed.text}”.` : 'The vault is empty.'
}

export function QuickOpen() {
  const paneIndex = useStone((s) => s.quickOpen)
  const setQuickOpen = useStone((s) => s.setQuickOpen)
  const notes = useStone((s) => s.notes)
  const documents = useStone((s) => s.documents)
  const openNote = useStone((s) => s.openNote)
  const openDocument = useStone((s) => s.openDocument)

  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const open = useMemo(() => paneIndex !== null, [paneIndex])
  const dialog = useRef<HTMLDivElement>(null)
  /** Read as it opens, so the list does not reorder while it is shown. */
  const [recent, setRecent] = useState<string[]>([])
  /** The note in front of the pane it was opened from, which `@` and `:` act on. */
  const [front, setFront] = useState<string | null>(null)
  /** The vault's code and data files, read as it opens. */
  const [files, setFiles] = useState<string[]>([])
  const [boards, setBoards] = useState<string[]>([])

  useFocusTrap(dialog, open)
  useOnePicker(open, () => setQuickOpen(null))
  const followPointer = usePointerRows(open, setCursor)

  useEffect(() => rememberOpenedNotes(), [])

  useEffect(() => {
    if (!open) return
    const state = useStone.getState()
    const pane = state.panes[paneIndex ?? 0]
    const target = pane?.tabs[pane.active]?.relPath ?? null
    // A code or text file in front counts too, for Go to line (decision 161).
    setFront(target && (state.docs[target] || (isDocTarget(target) && editorFor(target))) ? target : null)
    setRecent(recentNotes())
    void window.stone.files.list().then(setFiles, () => setFiles([]))
    void window.stone.canvas.list().then((list) => setBoards(list.map((board) => board.relPath)), () => setBoards([]))
    setQuery(takeInitialQuery())
    setCursor(0)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [open, paneIndex])

  /**
   * Send a target to a pane. `split` makes the new column first and opens into
   * that, which is how you get a note beside the one you were reading without
   * a second gesture.
   */
  const openWithSystem = (relPath: string): void => {
    setQuickOpen(null)
    const { settings, toast } = useStone.getState()
    // From the vault's root, so a picture there is not taken for the attachments folder's of the same name.
    const fail = (message: string): void => toast(message, 'error')
    void openVaultFile(`/${relPath}`, settings?.attachmentsFolder ?? 'Attachments', fail)
  }

  const send = (mode: Mode, into: (pane: number, newTab: boolean) => void, note?: string, file?: string, fileLine?: number): void => {
    const pane = paneIndex ?? 0
    setQuickOpen(null)
    useStone.getState().focusPane(pane)
    // The new split starts on the chosen note, not on a copy of the tab in front (decision 115).
    if (mode === 'split') useStone.getState().splitPane('right', note)
    const target = mode === 'split' ? useStone.getState().activePane : pane
    into(target, mode === 'tab')
    // Closing the dialog hands focus back to where it was, the editor the
    // chosen note just replaced, so typing went nowhere. Asked a frame later,
    // after that hand-back.
    // A code or text file takes the keys as a note does (decision 161).
    const focus = note ?? file
    // A note opened at a line is taken there by openNote; a file is taken there once its editor is drawn (decision 179).
    if (file && fileLine !== undefined) requestAnimationFrame(() => focusPaneEditorAt(target, file, fileLine))
    else if (focus) requestAnimationFrame(() => focusPaneEditor(target, focus))
  }

  const rows = useMemo<Row[]>(() => {
    if (paneIndex === null) return []
    const parsed = parseQuickQuery(query)

    if (parsed.kind === 'symbol') {
      return matchVaultHeadings(notes, parsed.text, LIMIT).map((heading) => ({
        key: `symbol:${heading.relPath}:${heading.line}`,
        name: heading.text,
        ranges: heading.ranges,
        where: `${treeLabel(heading.relPath)} · line ${heading.line + 1}`,
        icon: 'heading' as const,
        open: (mode: Mode) =>
          send(mode, (pane, newTab) => void openNote(heading.relPath, { pane, newTab, line: heading.line }), heading.relPath)
      }))
    }

    if (parsed.kind !== 'files') {
      const file = front && isDocTarget(front) ? editorFor(front) : null
      const content = front ? (useStone.getState().docs[front]?.content ?? file?.state.doc.toString()) : undefined
      if (!front || content === undefined) return []
      const jump = (line: number) => (): void =>
        file
          ? send('here', () => file.dispatch({ selection: { anchor: file.state.doc.line(line + 1).from }, scrollIntoView: true }), undefined, front)
          : send('here', (pane) => void openNote(front, { pane, line }), front)
      if (parsed.kind === 'line') {
        if (parsed.line === null) return []
        const line = Math.min(parsed.line, content.split('\n').length)
        const where = file ? front.split('/').pop()! : treeLabel(front)
        return [{ key: 'line', name: `Go to line ${line}`, ranges: [], where, icon: 'heading', open: jump(line - 1) }]
      }
      // A `#` in a code file is a comment, not a heading.
      if (file) return []
      return matchHeadings(headingsOf(content), parsed.text).map((heading) => ({
        key: `heading:${heading.line}`,
        name: heading.text,
        ranges: heading.ranges,
        where: `H${heading.level} · line ${heading.line + 1}`,
        icon: 'heading',
        open: jump(heading.line)
      }))
    }

    const q = parsed.text
    // A line typed after the name, from 0, and where the row says it goes (decision 179).
    const line = parsed.line === undefined ? undefined : parsed.line - 1
    const atLine = (where: string): string => (parsed.line === undefined ? where : `${where} · line ${parsed.line}`)
    const noteRows = byRecent(notes, (note) => note.relPath, q ? [] : recent).map((note, order) => {
      if (!q && note.relPath === front) return null
      const folder = folderOf(note.relPath) || 'Vault root'
      // The name the tree shows: the file name, or a daily note's date.
      const name = treeLabel(note.relPath)
      // Score the name and the whole path, and keep the better of the two —
      // typing a folder name has to find its notes, but a name match on the
      // same query is the more likely target and is weighted to say so.
      const byName = fuzzyWords(q, name)
      const byPath = fuzzyWords(q, note.relPath)
      if (!byName && !byPath) return null
      const nameWins = byName !== null && (!byPath || byName.score + 12 >= byPath.score)
      return {
        key: `note:${note.relPath}`,
        name,
        ranges: nameWins ? byName!.ranges : [],
        where: atLine(folder),
        icon: 'note' as const,
        score: nameWins ? byName!.score + 12 : byPath!.score,
        // With nothing typed, the notes opened last lead; otherwise recency only breaks ties.
        recency: q ? note.mtime : -order,
        open: (mode: Mode) =>
          send(mode, (pane, newTab) => void openNote(note.relPath, { pane, newTab, line }), note.relPath)
      }
    })

    const docRows = documents.map((doc) => {
      const hit = fuzzyWords(q, doc.name)
      if (!hit) return null
      return {
        key: `doc:${doc.id}`,
        name: doc.name,
        ranges: hit.ranges,
        where: [doc.kind.toUpperCase(), doc.folderPath || null].filter(Boolean).join(' · '),
        icon: 'doc' as const,
        score: hit.score,
        recency: q ? doc.mtime : -Infinity,
        open: (mode: Mode) =>
          send(mode, (pane, newTab) => openDocument(doc.path, { pane, newTab }), undefined, docTarget(doc.path))
      }
    })

    // Files only once something is typed: with nothing typed the list is the notes opened last.
    const vaultPath = useStone.getState().vaultPath
    const fileRows = (q && vaultPath ? files : []).map((relPath) => {
      const name = relPath.split('/').pop()!
      const hit = fuzzyWords(q, name) ?? fuzzyWords(q, relPath)
      if (!hit) return null
      const text = isTextFile(relPath)
      const absPath = `${vaultPath}/${relPath}`
      return {
        key: `file:${relPath}`,
        name,
        ranges: fuzzyWords(q, name)?.ranges ?? [],
        where: text ? atLine(folderOf(relPath) || 'Vault root') : folderOf(relPath) || 'Vault root',
        icon: text ? ('file' as const) : ('doc' as const),
        score: hit.score,
        recency: 0,
        // A picture or a PDF of the vault opens with the system's app, as its link and its card open it (decision 669).
        open: (mode: Mode) =>
          text
            ? send(mode, (pane, newTab) => openDocument(absPath, { pane, newTab }), undefined, docTarget(absPath), line)
            : openWithSystem(relPath)
      }
    })

    // A board opens in the canvas view (decision 485).
    const boardRows = (q ? boards : []).map((relPath) => {
      const name = relPath.split('/').pop()!
      const hit = fuzzyWords(q, name) ?? fuzzyWords(q, relPath)
      if (!hit) return null
      return {
        key: `board:${relPath}`,
        name,
        ranges: fuzzyWords(q, name)?.ranges ?? [],
        where: folderOf(relPath) || 'Vault root',
        icon: 'board' as const,
        score: hit.score,
        recency: 0,
        open: (mode: Mode) => {
          setQuickOpen(null)
          showBoard(relPath)
          // Boards stay a view of their own (decision 640), so the split and tab keys say so rather than nothing.
          if (mode !== 'here') toastBoardsView(mode)
        }
      }
    })

    const all = [...noteRows, ...docRows, ...fileRows, ...boardRows].filter(
      (row): row is NonNullable<typeof row> => row !== null
    )
    all.sort((a, b) => b.score - a.score || b.recency - a.recency)
    return all.slice(0, LIMIT)
  }, [paneIndex, query, notes, documents, files, boards, openNote, openDocument, recent, front])

  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(rows.length - 1, 0)))
  }, [rows.length])

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  if (paneIndex === null) return null

  const mac = window.stone.platform === 'darwin'

  return (
    <div className="overlay overlay--top" onMouseDown={() => setQuickOpen(null)} role="presentation">
      <div
        className="palette"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Go to file"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          className="palette__input"
          placeholder="Go to a note or document, @ a heading, # a heading anywhere, : a line…"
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
              rows[cursor]?.open(e.metaKey || e.ctrlKey ? 'tab' : e.shiftKey ? 'split' : 'here')
            } else if (e.key === 'Escape') {
              e.preventDefault()
              setQuickOpen(null)
            }
          }}
        />

        <div className="palette__list" ref={listRef}>
          {rows.length === 0 && (
            <p className="palette__empty">
              {emptyText(query, front !== null)}
            </p>
          )}

          {rows.map((row, index) => (
            <button
              key={row.key}
              type="button"
              className="palette__row"
              // The keys stay in the field, where the arrows, Enter and Escape work (decision 630).
              tabIndex={-1}
              data-active={index === cursor}
              onMouseMove={followPointer(index)}
              onClick={(e) => row.open(e.metaKey || e.ctrlKey ? 'tab' : e.shiftKey ? 'split' : 'here')}
            >
              <span className="palette__icon">
                {row.icon === 'doc' ? (
                  <IconFolder size={15} />
                ) : row.icon === 'heading' ? (
                  <IconHash size={15} />
                ) : row.icon === 'file' ? (
                  <IconBraces size={15} />
                ) : row.icon === 'board' ? (
                  <IconBoard size={15} />
                ) : (
                  <IconNote size={15} />
                )}
              </span>
              <span className="palette__label truncate">
                {highlight(row.name, row.ranges).map((chunk, i) =>
                  chunk.hit ? (
                    <b key={i} className="palette__hit">
                      {chunk.text}
                    </b>
                  ) : (
                    <span key={i}>{chunk.text}</span>
                  )
                )}
                <span className="palette__sub palette__sub--beside">{row.where}</span>
              </span>
            </button>
          ))}
        </div>

        <footer className="palette__foot">
          <span>
            <kbd>↵</kbd> open
          </span>
          <span>
            <kbd>{mac ? '⌘' : 'Ctrl'}↵</kbd> new tab
          </span>
          <span>
            <kbd>⇧↵</kbd> in a split
          </span>
        </footer>
      </div>
    </div>
  )
}
