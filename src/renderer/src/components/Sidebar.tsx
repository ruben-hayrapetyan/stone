import { LibrarySection } from './LibrarySection'
import { OpenEditors } from './OpenEditors'
import { useEffect, useMemo, useState, useRef, type ReactNode } from 'react'
import type { NoteMeta } from '@shared/types'
import { newNoteFolder, useStone, type OpenOpts } from '../store'
import { relativeDay, toISODate } from '../lib/dates'
import { folderOf, treeLabel } from '../lib/tree-label'
import { buildNoteTree, counted, definingNotes as findDefiningNotes, folderFiles, notesBeneath, type NoteFolder } from '../lib/note-tree'
import { ContextMenu, useContextMenu, type MenuItem } from './ContextMenu'
import { exportNoteToPdf } from '../export-note'
import {
  IconBoard,
  IconChevronRight,
  IconCopy,
  IconFolder,
  IconCollapseAll,
  IconNote,
  IconPlus,
  IconPrint,
  IconStar,
  IconTasks,
  IconTrash
} from '../ui/icons'
import { PageIcon } from './PageDressing'
import { describeError } from '../lib/errors'
import { cleanNoteName, folderNameProblem, foldersIn, namesInFolder, noteNameProblem } from '../lib/note-name'
import { InlineName } from './InlineName'
import { seedTreeTabStop, useTreeKeyboard } from '../lib/tree-keys'
import { useTreeRename, type RenameTarget } from './tree-rename'
import { useTreeDrop, type TreeDrop } from './tree-dnd'
import { useTreeFollow } from './tree-follow'
import { useFolderCollapse } from './tree-collapse'
import { isSelected, selectTreeRow, useTreeSelection } from '../tree-selection'
import { useTreeSelect } from './tree-select'
import { actedOn, type Row } from '../lib/tree-multi'
import { bulkMenu } from '../tree-bulk'
import { moveNoteTo } from '../move-note'
import { focusPaneEditor } from '../lib/pane-focus'
import { treeIndent } from '../lib/tree-indent'
import { folded } from '@shared/folded'
import { useBoards } from '../boards'
import { TreeBoardRow } from './TreeBoardRow'
import { askNewBoard, createBoardAndOpen, moveBoardTo, newBoardProblem, trashBoard } from '../board-files'
import { showBoard } from '../open-board'

/** A note or folder being named in a box in the tree, and where it goes. */
interface Naming {
  kind: 'note' | 'board' | 'folder'
  folder: string
  /** The template a new note starts from. */
  template?: string
}


/**
 * Whether a note's name, path, tags, aliases or opening hold the filter's text, in either Unicode form (third audit,
 * files-search 4).
 */
function matches(note: NoteMeta, needle: string): boolean {
  if (!needle) return true
  const q = folded(needle)
  return (
    folded(note.title).includes(q) ||
    folded(note.relPath).includes(q) ||
    note.tags.some((t) => folded(t).includes(q)) ||
    note.aliases.some((a) => folded(a).includes(q)) ||
    folded(note.excerpt).includes(q)
  )
}

function NoteRow({
  note,
  depth,
  active,
  favorited,
  onOpen,
  onMenu,
  drop,
  takesDrops = false,
  where = ''
}: {
  drop: TreeDrop
  /** The folder a filter's match is in, since its list is flat (decision 187). */
  where?: string
  /** Only a row in the tree itself takes drops; a favourite or a search result is not where its note lives. */
  takesDrops?: boolean
  note: NoteMeta
  depth: number
  active: boolean
  favorited: boolean
  onOpen: (relPath: string, opts: OpenOpts) => void
  onMenu: (event: React.MouseEvent, note: NoteMeta) => void
}) {
  const open = note.openCount
  const selected = useTreeSelection((selection) => isSelected(selection, 'note', note.relPath))
  return (
    <button
      type="button"
      className="treerow"
      data-treerow
      data-path={note.relPath}
      data-kind="note"
      role="treeitem"
      tabIndex={-1}
      aria-current={active}
      aria-selected={selected}
      {...drop.dragProps({ kind: 'note', path: note.relPath })}
      // A drop on a note lands in the folder it sits in, as in VS Code.
      {...(takesDrops && drop.dropProps(note.relPath.includes('/') ? note.relPath.slice(0, note.relPath.lastIndexOf('/')) : ''))}
      style={treeIndent(depth)}
      data-tip={`${note.relPath} · edited ${relativeDay(toISODate(new Date(note.mtime)))}`}
      onClick={(e) => onOpen(note.relPath, { newTab: e.metaKey || e.ctrlKey })}
      // One click previews, two keep it: the second click is what says this is
      // where you are working rather than something you were looking through,
      // so the keyboard goes there too, as in VS Code (decision 124).
      onDoubleClick={() => {
        onOpen(note.relPath, { keep: true })
        focusPaneEditor(useStone.getState().activePane, note.relPath)
      }}
      onAuxClick={(e) => {
        if (e.button === 1) onOpen(note.relPath, { newTab: true })
      }}
      onContextMenu={(e) => onMenu(e, note)}
    >
      <span className="treerow__twist" />
      <span className="treerow__icon">
        {note.icon ? <PageIcon icon={note.icon} className="treerow__emoji" /> : <IconNote size={15} />}
      </span>
      <span className="treerow__label truncate">{treeLabel(note.relPath)}</span>
      {where && <span className="treerow__where truncate">{where}</span>}
      {favorited && <IconStar size={11} className="treerow__star" />}
      {open > 0 && (
        <span className="treerow__tasks" aria-label={counted(open, 'open task')} data-tip={counted(open, 'open task')}>
          <IconTasks size={11} />
          {open}
        </span>
      )}
    </button>
  )
}

function FolderRows({
  folder,
  depth,
  collapsed,
  toggle,
  activeRelPath,
  favorites,
  onOpen,
  onNoteMenu,
  onBoardMenu,
  onFolderMenu,
  drop,
  onNewNote,
  naming,
  renderNaming,
  renaming,
  renderRenaming
}: {
  folder: NoteFolder<NoteMeta>
  depth: number
  collapsed: Set<string>
  toggle: (path: string) => void
  activeRelPath: string | null
  favorites: string[]
  onOpen: (relPath: string, opts: OpenOpts) => void
  onNoteMenu: (event: React.MouseEvent, note: NoteMeta) => void
  onBoardMenu: (event: React.MouseEvent, relPath: string) => void
  onFolderMenu: (event: React.MouseEvent, path: string) => void
  drop: TreeDrop
  onNewNote: (path: string) => void
  naming: Naming | null
  renderNaming: (depth: number) => ReactNode
  renaming: RenameTarget | null
  renderRenaming: (depth: number) => ReactNode
}) {
  const selection = useTreeSelection()
  return (
    <>
      {naming?.folder === folder.path && renderNaming(depth)}
      {folder.folders.map((child) => {
        const isCollapsed = collapsed.has(child.path)
        const count = notesBeneath(child)
        return (
          <div key={child.path}>
            {renaming?.kind === 'folder' && renaming.path === child.path ? (
              renderRenaming(depth)
            ) : (
            <div
              className="treerow treerow--folder"
              data-treerow
              data-path={child.path}
              data-kind="folder"
              role="treeitem"
              tabIndex={-1}
              aria-selected={isSelected(selection, 'folder', child.path)}
              aria-expanded={!isCollapsed}
              aria-label={`${child.name}, ${counted(count, 'note')}`}
              data-drop={drop.target === child.path}
              style={treeIndent(depth)}
              onContextMenu={(e) => onFolderMenu(e, child.path)}
              {...drop.dragProps({ kind: 'folder', path: child.path })}
              {...drop.dropProps(child.path, isCollapsed)}
            >
              {/*
               * The twisty and the name both expand and collapse, as in any file
               * tree. Opening the folder's note is in its menu: a click that wrote
               * Folder/Folder.md filled vaults with files nobody meant to make.
               * They are for the pointer: the row is the one Tab stop, the arrows
               * open and close it, and each was a Tab stop of its own (decision 682).
               */}
              <button
                type="button"
                tabIndex={-1}
                className={`treerow__twist treerow__twist--btn ${isCollapsed ? '' : 'treerow__twist--open'}`}
                aria-expanded={!isCollapsed}
                aria-label={isCollapsed ? `Expand ${child.name}` : `Collapse ${child.name}`}
                onClick={() => toggle(child.path)}
              >
                <IconChevronRight size={12} />
              </button>
              <button
                type="button"
                tabIndex={-1}
                className="treerow__open"
                aria-expanded={!isCollapsed}
                onClick={() => toggle(child.path)}
              >
                <span className="treerow__icon">
                  {child.note?.icon ? (
                    <PageIcon icon={child.note.icon} className="treerow__emoji" />
                  ) : (
                    <IconFolder size={14} />
                  )}
                </span>
                <span className="treerow__label truncate">{child.name}</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                className="treerow__add"
                aria-label={`New note in ${child.name}`}
                data-tip={`New note in ${child.name}`}
                onClick={(e) => {
                  e.stopPropagation()
                  onNewNote(child.path)
                }}
              >
                <IconPlus size={12} />
              </button>
              <span className="treerow__count" data-tip={counted(count, 'note')}>
                {count}
              </span>
            </div>
            )}
            {!isCollapsed && (
              <FolderRows
                folder={child}
                depth={depth + 1}
                collapsed={collapsed}
                toggle={toggle}
                activeRelPath={activeRelPath}
                favorites={favorites}
                onOpen={onOpen}
                onNoteMenu={onNoteMenu}
                onBoardMenu={onBoardMenu}
                onFolderMenu={onFolderMenu}
                drop={drop}
                onNewNote={onNewNote}
                naming={naming}
                renderNaming={renderNaming}
                renaming={renaming}
                renderRenaming={renderRenaming}
              />
            )}
          </div>
        )
      })}
      {folderFiles(folder).map((file) => {
        if (file.kind === 'board') {
          if (renaming?.kind === 'board' && renaming.path === file.relPath) {
            return <div key={file.relPath}>{renderRenaming(depth)}</div>
          }
          return (
            <TreeBoardRow key={file.relPath} relPath={file.relPath} depth={depth} onMenu={onBoardMenu} drop={drop} />
          )
        }
        const { note } = file
        return renaming?.kind === 'note' && renaming.path === note.relPath ? (
          <div key={note.relPath}>{renderRenaming(depth)}</div>
        ) : (
        <NoteRow
          key={note.relPath}
          note={note}
          depth={depth}
          active={note.relPath === activeRelPath}
          favorited={favorites.includes(note.relPath)}
          onOpen={onOpen}
          onMenu={onNoteMenu}
          drop={drop}
          takesDrops
        />
        )
      })}
    </>
  )
}

export function Sidebar() {
  const vaultPath = useStone((s) => s.vaultPath)
  const notes = useStone((s) => s.notes)
  const stats = useStone((s) => s.stats)
  const folderList = useStone((s) => s.folders)
  const templates = useStone((s) => s.templates)
  const settings = useStone((s) => s.settings)
  const activeRelPath = useStone((s) => s.activeRelPath)
  const openNote = useStone((s) => s.openNote)
  const newNote = useStone((s) => s.newNote)
  const newNoteFromTemplate = useStone((s) => s.newNoteFromTemplate)
  const createNote = useStone((s) => s.createNote)
  const createFromTemplate = useStone((s) => s.createFromTemplate)
  const openFolderNote = useStone((s) => s.openFolderNote)
  const deleteNote = useStone((s) => s.deleteNote)
  const duplicateNote = useStone((s) => s.duplicateNote)
  const toggleFavorite = useStone((s) => s.toggleFavorite)
  const refreshVault = useStone((s) => s.refreshVault)
  const toast = useStone((s) => s.toast)
  const askText = useStone((s) => s.askText)

  const [naming, setNaming] = useState<Naming | null>(null)
  const [filter, setFilter] = useState('')
  const { menu, open: openMenu, close: closeMenu } = useContextMenu()
  const treeRef = useRef<HTMLDivElement>(null)

  // One row has to be in the tab order or the tree is unreachable by keyboard;
  // after that the roving tabindex in the handler takes over.
  useEffect(() => {
    seedTreeTabStop(treeRef.current)
  })

  const { collapsed, toggle, reveal, collapseAll } = useFolderCollapse(
    vaultPath,
    folderList,
    notes.map((n) => n.relPath),
    activeRelPath
  )
  const favorites = settings?.favorites ?? []

  const filtered = useMemo(() => {
    return notes.filter((n) => matches(n, filter))
  }, [notes, filter])

  /** Folder path → the note defining it, from every note rather than the filtered set. */
  const definingNotes = useMemo(() => findDefiningNotes(notes), [notes])

  const boards = useBoards((s) => s.boards)
  const tree = useMemo(
    () => buildNoteTree(filtered, folderList, definingNotes, boards),
    [filtered, folderList, definingNotes, boards]
  )
  // A filter lists its matches flat, rather than making you open folders to find them.
  const matchesShown = useMemo(() => filtered.slice(0, 100), [filtered])
  const searching = filter.trim().length > 0
  // Empty folders are worth drawing too: a vault set up before its first note showed "No pages yet" (decision 116).
  const hasTree = filtered.length > 0 || (!searching && (folderList.length > 0 || boards.length > 0))

  const { renaming, startRenaming, renderRenaming, onRowAction } = useTreeRename({
    inTree: !searching && hasTree,
    reveal
  })
  const onTreeKeyDown = useTreeKeyboard(treeRef, onRowAction)
  const select = useTreeSelect(treeRef)
  // A new note goes where the tree's selection is, as in VS Code; opening a note elsewhere moves the selection
  // to it, unless it is one of several selected, which opening one of them should not undo.
  useEffect(() => {
    if (activeRelPath === null) return
    const selection = useTreeSelection.getState()
    if (selection.rows.length > 1 && isSelected(selection, 'note', activeRelPath)) return
    selectTreeRow({ kind: 'note', path: activeRelPath })
  }, [activeRelPath])
  const drop = useTreeDrop(reveal)
  useTreeFollow({
    activeRelPath,
    reveal,
    collapseAll,
    showTree: () => setFilter('')
  })
  const favoriteNotes = useMemo(
    () => favorites.map((f) => notes.find((n) => n.relPath === f)).filter((n): n is NoteMeta => Boolean(n)),
    [favorites, notes]
  )

  const open = (relPath: string, opts: OpenOpts): void => {
    void openNote(relPath, opts)
  }

  /** With several rows selected and this one among them, the menu is about all of them. */
  const menuForSeveral = (event: React.MouseEvent, row: Row): boolean => {
    const rows = actedOn(useTreeSelection.getState(), row)
    if (rows.length > 1) openMenu(event, bulkMenu(rows))
    return rows.length > 1
  }

  // A board's menu, as a note's, for what applies to a board (decision 578).
  const boardMenu = (event: React.MouseEvent, relPath: string): void => {
    if (menuForSeveral(event, { kind: 'board', path: relPath })) return
    openMenu(event, [
      { id: 'open', label: 'Open', run: () => showBoard(relPath) },
      { id: 'rename', label: 'Rename', keys: 'F2', run: () => startRenaming({ kind: 'board', path: relPath }) },
      {
        id: 'move',
        label: 'Move to…',
        icon: <IconFolder size={13} />,
        run: () => void moveBoardTo(relPath).catch((err) => toast(describeError(err), 'error'))
      },
      { id: 'reveal', label: 'Show in folder', run: () => void window.stone.vault.revealInFolder(relPath) },
      {
        id: 'delete',
        label: 'Move to trash',
        icon: <IconTrash size={13} />,
        danger: true,
        separated: true,
        run: () => void trashBoard(relPath).catch((err) => toast(describeError(err), 'error'))
      }
    ])
  }

  const noteMenu = (event: React.MouseEvent, note: NoteMeta): void => {
    if (menuForSeveral(event, { kind: 'note', path: note.relPath })) return
    const items: MenuItem[] = [
      { id: 'open-tab', label: 'Open in a new tab', run: () => void openNote(note.relPath, { newTab: true }) },
      {
        id: 'open-split',
        label: 'Open in a split',
        run: () => {
          useStone.getState().splitPane()
          void openNote(note.relPath, { pane: useStone.getState().panes.length - 1 })
        }
      },
      {
        id: 'favorite',
        label: favorites.includes(note.relPath) ? 'Remove from favourites' : 'Add to favourites',
        icon: <IconStar size={13} />,
        run: () => void toggleFavorite(note.relPath)
      },
      {
        id: 'duplicate',
        label: 'Duplicate',
        icon: <IconCopy size={13} />,
        run: () => void duplicateNote(note.relPath)
      },
      {
        id: 'rename',
        label: 'Rename',
        keys: 'F2',
        run: () => startRenaming({ kind: 'note', path: note.relPath })
      },
      { id: 'move', label: 'Move to…', icon: <IconFolder size={13} />, run: () => void moveNoteTo(note.relPath) },
      {
        id: 'export-pdf',
        label: 'Export as PDF',
        icon: <IconPrint size={13} />,
        run: () => void exportNoteToPdf(note.relPath)
      },
      {
        id: 'reveal',
        label: 'Show in folder',
        run: () => void window.stone.vault.revealInFolder(note.relPath)
      },
      {
        id: 'delete',
        label: 'Move to trash',
        icon: <IconTrash size={13} />,
        danger: true,
        separated: true,
        run: () => void deleteNote(note.relPath)
      }
    ]
    openMenu(event, items)
  }

  /**
   * Create a folder, at the vault root or inside another.
   *
   * Both entry points land here — the toolbar button with `''`, the folder
   * context menu with the folder's path — because they were separate copies of
   * the same broken `window.prompt` call and only one of them ever got looked
   * at.
   */
  const newFolder = async (parent: string): Promise<void> => {
    const name = await askText({
      title: parent ? `New folder inside ${parent.split('/').pop()}` : 'New folder',
      placeholder: 'Folder name',
      confirmLabel: 'Create folder'
    })
    if (!name) return
    try {
      const { relPath } = await window.stone.folders.create(parent ? `${parent}/${name}` : name)
      await refreshVault()
      // A new folder inside a collapsed parent would otherwise be invisible.
      reveal(parent)
      toast(`Created ${relPath}.`, 'success')
    } catch (err) {
      toast(describeError(err), 'error')
    }
  }

  /**
   * Name a new note or folder in a box where it will appear, as VS Code does.
   * When the tree isn't on screen (a filter is typed) or the folder
   * isn't in it yet, there is no row to put the box on, so the dialog asks.
   */
  const startNaming = (next: Naming): void => {
    const inTree =
      next.folder === '' || folderList.includes(next.folder) || notes.some((n) => n.relPath.startsWith(`${next.folder}/`))
    if (searching || !hasTree || !inTree) {
      if (next.kind === 'folder') void newFolder(next.folder)
      else if (next.kind === 'board') void askNewBoard(next.folder).catch((err) => toast(describeError(err), 'error'))
      else if (next.template) void newNoteFromTemplate(next.template)
      else void newNote(next.folder)
      return
    }
    // The box has to be seen: open the folder and every folder above it.
    reveal(next.folder)
    setNaming(next)
  }

  const namingProblem = (current: Naming, raw: string): string | null =>
    current.kind === 'board'
      ? newBoardProblem(current.folder, raw)
      : current.kind === 'note'
      ? noteNameProblem(raw, namesInFolder(notes.map((n) => n.relPath), current.folder))
      : folderNameProblem(raw, foldersIn(folderList, current.folder))

  const finishNaming = async (current: Naming, name: string | null): Promise<void> => {
    setNaming(null)
    if (name === null) return
    if (current.kind === 'board') {
      await createBoardAndOpen(current.folder, name).catch((err) => toast(describeError(err), 'error'))
      return
    }
    if (current.kind === 'note') {
      if (current.template) await createFromTemplate(cleanNoteName(name), current.template, current.folder)
      else await createNote(cleanNoteName(name), current.folder)
      return
    }
    try {
      await window.stone.folders.create(current.folder ? `${current.folder}/${name.trim()}` : name.trim())
      await refreshVault()
    } catch (err) {
      toast(describeError(err), 'error')
    }
  }

  const renderNaming = (depth: number): ReactNode =>
    naming && (
      <InlineName
        key={`${naming.kind}:${naming.folder}`}
        kind={naming.kind}
        folder={naming.folder}
        depth={depth}
        problemFor={(raw) => namingProblem(naming, raw)}
        onDone={(name) => void finishNaming(naming, name)}
      />
    )

  const folderMenu = (event: React.MouseEvent, path: string): void => {
    if (menuForSeveral(event, { kind: 'folder', path })) return
    const items: MenuItem[] = [
      {
        id: 'folder-note',
        label: definingNotes.has(path) ? 'Open folder note' : 'Add a folder note',
        icon: <IconNote size={13} />,
        run: () => void openFolderNote(path)
      },
      ...(definingNotes.has(path)
        ? [
            {
              id: 'folder-note-tab',
              label: 'Open folder note in a new tab',
              run: () => void openFolderNote(path, { newTab: true })
            }
          ]
        : []),
      {
        id: 'new-note',
        label: 'New note here',
        icon: <IconPlus size={13} />,
        run: () => startNaming({ kind: 'note', folder: path })
      },
      {
        id: 'new-board',
        label: 'New board here',
        icon: <IconBoard size={13} />,
        run: () => startNaming({ kind: 'board', folder: path })
      },
      {
        id: 'new-folder',
        label: 'New folder inside',
        icon: <IconFolder size={13} />,
        run: () => startNaming({ kind: 'folder', folder: path })
      },
      {
        id: 'rename',
        label: 'Rename folder',
        keys: 'F2',
        run: () => startRenaming({ kind: 'folder', path })
      },
      {
        id: 'delete',
        label: 'Move folder to trash',
        icon: <IconTrash size={13} />,
        danger: true,
        separated: true,
        run: () => void useStone.getState().deleteFolder(path)
      }
    ]
    openMenu(event, items)
  }

  const newNoteMenu = (event: React.MouseEvent): void => {
    const folder = newNoteFolder()
    if (templates.length === 0) {
      startNaming({ kind: 'note', folder })
      return
    }
    openMenu(event, [
      { id: 'blank', label: 'Blank note', run: () => startNaming({ kind: 'note', folder }) },
      ...templates.map((template) => ({
        id: template.relPath,
        label: `${template.icon ? `${template.icon} ` : ''}${template.title}`,
        run: () => startNaming({ kind: 'note', folder, template: template.relPath })
      }))
    ])
  }

  return (
    <aside className="sidebar">
      <div className="sidebar__inner">
        <div className="sidebar__head">
          <input
            className="field sidebar__filter"
            placeholder="Search notes"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Search notes"
          />
        </div>

        <OpenEditors />

        <div
            className="sidebar__list"
            ref={treeRef}
            role="tree"
            aria-label="Notes"
            aria-multiselectable
            onKeyDown={select.withShift(onTreeKeyDown)}
            onFocus={select.onFocus}
            onMouseDownCapture={select.onMouseDownCapture}
            onMouseUpCapture={select.onMouseUpCapture}
            onClickCapture={select.onClickCapture}
            onContextMenuCapture={select.onContextMenuCapture}
            data-drop-root={drop.target === ''}
            {...drop.dropProps('')}
          >
            {favoriteNotes.length > 0 && !searching && (
              <>
                <div className="sidebar__group eyebrow">Favourites</div>
                <div role="group" aria-label="Favourites" data-section="favourites">
                  {favoriteNotes.map((note) => (
                    <NoteRow
                      key={`fav-${note.relPath}`}
                      note={note}
                      depth={0}
                      active={note.relPath === activeRelPath}
                      favorited
                      onOpen={open}
                      onMenu={noteMenu}
                      drop={drop}
                    />
                  ))}
                </div>
                <div className="sidebar__group eyebrow">All notes</div>
              </>
            )}

            {!hasTree && (
              <div className="empty" style={{ padding: 'var(--sp-5) var(--sp-2)' }}>
                <div className="empty__inner">
                  <p className="empty__body">
                    {searching ? 'No notes match that search.' : 'No notes yet.'}
                  </p>
                  <button
                    type="button"
                    className="btn btn--outline"
                    onClick={() => void newNote()}
                  >
                    <IconPlus size={13} />
                    New note
                  </button>
                </div>
              </div>
            )}

            {/* A search should show hits directly, not make you expand folders. */}
            {searching
              ? matchesShown.map((note) => (
                  <NoteRow
                    key={note.relPath}
                    note={note}
                    depth={0}
                    where={folderOf(note.relPath)}
                    active={note.relPath === activeRelPath}
                    favorited={favorites.includes(note.relPath)}
                    onOpen={open}
                    onMenu={noteMenu}
                    drop={drop}
                  />
                ))
              : hasTree && (
                  <FolderRows
                    folder={tree}
                    depth={0}
                    collapsed={collapsed}
                    toggle={toggle}
                    activeRelPath={activeRelPath}
                    favorites={favorites}
                    onOpen={open}
                    onNoteMenu={noteMenu}
                    onBoardMenu={boardMenu}
                    onFolderMenu={folderMenu}
                    drop={drop}
                    onNewNote={(path) => startNaming({ kind: 'note', folder: path })}
                    naming={naming}
                    renderNaming={renderNaming}
                    renaming={renaming}
                    renderRenaming={renderRenaming}
                  />
                )}
            {searching && filtered.length > matchesShown.length && (
              <p className="sidebar__more">
                {matchesShown.length} of {filtered.length} notes shown. Type more to narrow them down.
              </p>
            )}
          </div>

        <LibrarySection filter={filter} />

        <div className="sidebar__foot">
          <button
            type="button"
            className="btn btn--sm sidebar__new"
            onClick={newNoteMenu}
            data-tip={templates.length > 0 ? 'New note, blank or from a template' : 'New note'}
          >
            <IconPlus size={13} />
            New note
          </button>
          <button
            type="button"
            className="btn btn--sm btn--icon"
            aria-label="New folder"
            data-tip="New folder at the top of the vault"
            onClick={() => startNaming({ kind: 'folder', folder: '' })}
          >
            <IconFolder size={13} />
          </button>
          <button
            type="button"
            className="btn btn--sm btn--icon"
            aria-label="Collapse all folders"
            data-tip="Collapse all folders"
            onClick={collapseAll}
          >
            <IconCollapseAll size={13} />
          </button>
          <button
            type="button"
            className="btn btn--sm btn--icon"
            aria-label="Trash"
            data-tip="Open the trash"
            onClick={() => useStone.getState().setView('trash')}
          >
            <IconTrash size={13} />
          </button>
        </div>
        <div className="sidebar__foot sidebar__foot--stats">
          <span>{counted(stats?.notes ?? 0, 'note')}</span>
          <span>{counted(stats?.openTasks ?? 0, 'open task')}</span>
        </div>
      </div>

      {menu && <ContextMenu state={menu} onClose={closeMenu} />}
    </aside>
  )
}
