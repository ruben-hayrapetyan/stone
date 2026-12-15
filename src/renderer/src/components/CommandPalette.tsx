import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { SearchHit } from '@shared/types'
import { useStone } from '../store'
import { COMMANDS, commandLabel } from '../commands'
import { keysShown } from '../shown-keys'
import { formatChord } from '../lib/keys'
import { IconFolder, IconNote, IconPuzzle, IconSearch } from '../ui/icons'
import { useFocusTrap } from '../lib/focus-trap'
import { useOnePicker } from '../lib/one-picker'
import { focusPaneEditor } from '../lib/pane-focus'
import { usePointerRows } from './use-pointer-rows'
import { rankPalette } from '../lib/palette-rank'
import { folderOf, treeLabel } from '../lib/tree-label'
import { commandUsed, recentCommands } from '../recents'
import { composing } from '../lib/composing'

interface Command {
  id: string
  label: string
  hint?: string
  icon: ReactNode
  usesQuery?: boolean
  run: () => void
}

export function CommandPalette() {
  const open = useStone((s) => s.paletteOpen)
  const setPalette = useStone((s) => s.setPalette)
  const notes = useStone((s) => s.notes)
  const settings = useStone((s) => s.settings)
  const pluginCommands = useStone((s) => s.pluginCommands)
  const openNote = useStone((s) => s.openNote)
  const documents = useStone((s) => s.documents)
  const openDocument = useStone((s) => s.openDocument)

  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  /** The query the hits answer; Enter waits while it lags behind what is typed. */
  const [searchedFor, setSearchedFor] = useState('')
  const enterPending = useRef(false)
  const [cursor, setCursor] = useState(0)
  /** Read as the palette opens, so the list does not reorder under the pointer. */
  const [recent, setRecent] = useState<string[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDivElement>(null)

  useFocusTrap(dialog, open)
  useOnePicker(open, () => setPalette(false))
  const followPointer = usePointerRows(open, setCursor)

  useEffect(() => {
    if (open) {
      setQuery('')
      setCursor(0)
      setRecent(recentCommands())
      enterPending.current = false
      // Focus after the rise animation starts so the caret does not jump.
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  // Full-text search runs in main; debounce so typing stays smooth on big vaults.
  useEffect(() => {
    if (!open) return
    const trimmed = query.trim()
    // A new query puts the cursor back on its best match.
    setCursor(0)
    if (!trimmed) {
      setHits([])
      setSearchedFor('')
      return
    }
    const timer = setTimeout(() => {
      const answer = (found: SearchHit[]): void => {
        setHits(found)
        setSearchedFor(trimmed)
      }
      void window.stone.search
        .query(trimmed, { limit: 30 })
        .then(answer)
        .catch(() => answer([]))
    }, 90)
    return () => clearTimeout(timer)
  }, [query, open])

  const commands = useMemo<Command[]>(() => {
    const overrides = settings?.keybindings ?? {}
    const ctx = { query }
    const built = COMMANDS.filter((c) => !c.paletteHidden).map((command) => {
      const Icon = command.icon
      const [chord = command.editorKeys?.[0]] = keysShown(command, overrides)
      return {
        id: command.id,
        label: commandLabel(command, ctx),
        hint: chord ? formatChord(chord) : undefined,
        icon: <Icon size={15} />,
        usesQuery: command.usesQuery,
        run: () => command.run(ctx)
      }
    })

    // Plugin commands sit alongside the built-in ones rather than in a section
    // of their own: to the person typing, where a command came from is trivia.
    return [
      ...built,
      ...pluginCommands.map((command) => ({
        id: `${command.pluginId}:${command.id}`,
        label: command.name,
        icon: <IconPuzzle size={15} />,
        run: () => void window.stone.plugins.run(command.pluginId, command.id)
      }))
    ]
  }, [query, settings, pluginCommands])

  const allNotes = useMemo(
    () =>
      notes.map<SearchHit>((n) => ({
        relPath: n.relPath,
        title: n.title,
        score: 0,
        excerpt: n.excerpt,
        matchedTerms: [],
        matches: [],
        count: 0
      })),
    [notes]
  )

  // Documents rank alongside notes: searching for a thing should not require knowing what kind of file it is.
  const rows = useMemo(
    () => rankPalette({ query, commands, documents, notes: allNotes, hits: query.trim() === searchedFor ? hits : [], recent }),
    [query, commands, documents, allNotes, hits, searchedFor, recent]
  )
  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(rows.length - 1, 0)))
  }, [rows.length])

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  const activate = (index: number): void => {
    const row = rows[index]
    if (!row) return
    setPalette(false)
    if (row.kind === 'command') {
      commandUsed(row.command.id)
      row.command.run()
    }
    else if (row.kind === 'doc') openDocument(row.doc.path)
    else {
      void openNote(row.note.relPath)
      // As in quick open: closing hands focus back to the editor the note replaced.
      const pane = useStone.getState().activePane
      requestAnimationFrame(() => focusPaneEditor(pane, row.note.relPath))
    }
  }

  const searching = query.trim() !== '' && query.trim() !== searchedFor

  // Enter pressed before the search answered runs once it has, on the rows it ranks.
  useEffect(() => {
    if (!enterPending.current || searching) return
    enterPending.current = false
    activate(cursor)
  })

  if (!open) return null

  return (
    <div className="overlay overlay--top" onMouseDown={() => setPalette(false)} role="presentation">
      <div
        className="palette"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          className="palette__input"
          placeholder="Search notes, or type a command…"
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
              if (searching) enterPending.current = true
              else activate(cursor)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              setPalette(false)
            }
          }}
        />

        <div className="palette__list" ref={listRef}>
          {rows.length === 0 && (
            <p className="palette__empty">No notes match “{query.trim()}”.</p>
          )}

          {rows.map((row, index) => (
            <Fragment key={row.kind === 'command' ? row.command.id : row.kind === 'doc' ? `doc:${row.doc.id}` : row.note.relPath}>
              {rows[index - 1]?.section !== row.section && (
                <div className="palette__group eyebrow">{row.section}</div>
              )}
              <button
                type="button"
                className="palette__row"
                // The keys stay in the field, where the arrows, Enter and Escape work (decision 630).
                tabIndex={-1}
                data-active={index === cursor}
                onMouseMove={followPointer(index)}
                onClick={() => activate(index)}
              >
                {row.kind === 'command' && (
                  <>
                    <span className="palette__icon">{row.command.icon}</span>
                    <span className="palette__label truncate">{row.command.label}</span>
                    {row.command.hint && <span className="palette__kbd">{row.command.hint}</span>}
                  </>
                )}
                {row.kind === 'doc' && (
                  <>
                    <span className="palette__icon">
                      <IconFolder size={15} />
                    </span>
                    <span className="palette__label truncate">
                      {row.doc.name}
                      <span className="palette__sub" style={{ display: 'block' }}>
                        {row.doc.kind.toUpperCase()}
                        {row.doc.pageCount ? ` · ${row.doc.pageCount} pages` : ''}
                        {row.doc.evicted ? ' · not downloaded' : ''}
                      </span>
                    </span>
                  </>
                )}
                {row.kind === 'note' && (
                  <>
                    <span className="palette__icon">
                      {query.trim() ? <IconSearch size={15} /> : <IconNote size={15} />}
                    </span>
                    <span className="palette__label truncate">
                      {treeLabel(row.note.relPath)}
                      <span className="palette__sub" style={{ display: 'block' }}>
                        {[folderOf(row.note.relPath), row.note.excerpt?.slice(0, 90)].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </>
                )}
              </button>
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  )
}
