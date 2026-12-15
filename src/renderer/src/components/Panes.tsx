import { Fragment, useEffect, useRef, useState, type DragEvent, type ReactNode, type RefObject } from 'react'
import { isTextFile } from '@shared/text-files'
import { linkNameFor } from '@shared/link-name'
import { TextFilePane } from './TextFilePane'
import { docPathOf, isDocTarget, useStone } from '../store'
import { canSplit as gridCanSplit, columnsOf } from '../lib/pane-grid'
import { setTabPinned } from '../tab-pinning'
import { ColumnDivider, RowDivider } from './PaneDividers'
import { treeLabel } from '../lib/tree-label'
import { COMMANDS } from '../commands'
import { keysShown } from '../shown-keys'
import { keysToFront } from '../region-focus'
import { NoteView } from './NoteView'
import { StartPage } from './StartPage'
import { DocumentPane } from './DocumentPane'
import { ContextMenu, useContextMenu, type MenuItem } from './ContextMenu'
import { Tip } from '../ui/Tip'
import { IconCopy, IconFolder, IconGrip, IconPin, IconPlus, IconSplit, IconX } from '../ui/icons'
import { useTabStrip } from './use-tab-strip'
import { tabAccessibleName, tabFolders } from '../lib/tab-names'
import { tabPlaceKey } from '../lib/tab-places'

/**
 * Tabs and split panes.
 *
 * Up to three panes side by side, each with its own tab strip and its own
 * back/forward stack. Buffers are shared: the same note open twice is one
 * document, so an edit in the left pane appears in the right one immediately
 * rather than racing it to disk.
 *
 * The layout is built by hand rather than dragged out of a menu. A tab can be
 * pulled anywhere — another strip, a slot in this one, or the edge of a pane,
 * which tears it out into a split of its own — and a whole split can be picked
 * up by its grip and dropped somewhere else in the row, or dropped onto
 * another split to fold the two together. Dividers drag to resize.
 */

/** A tab's label, for a note or a document alike. */
export function tabLabel(target: string): string {
  if (isDocTarget(target))
    return docPathOf(target)
      .split('/')
      .pop()!
      .replace(/\.(pdf|epub)$/i, '')
  // A note is named on its tab as the tree names it, so a daily note reads as its date.
  return treeLabel(target)
}

/** The path a tab's folder is read from: the note's place in the vault, or the document's on disk. */
const tabPath = (target: string): string => (isDocTarget(target) ? docPathOf(target) : target)

/** Where a drop would land, as a fraction of the pane's width. */
type Zone = 'left' | 'center' | 'right'

const EDGE = 0.28

function zoneAt(event: DragEvent<HTMLElement>): Zone {
  const rect = event.currentTarget.getBoundingClientRect()
  const x = (event.clientX - rect.left) / (rect.width || 1)
  if (x < EDGE) return 'left'
  if (x > 1 - EDGE) return 'right'
  return 'center'
}

/**
 * The drop surface over a pane's body, alive only while something is being
 * dragged. The edges make a new split at this column; the middle drops into
 * the pane that is already there.
 */
function DropZones({ paneIndex }: { paneIndex: number }) {
  const drag = useStone((s) => s.paneDrag)
  const panes = useStone((s) => s.panes)
  const moveTab = useStone((s) => s.moveTab)
  const tabToNewPane = useStone((s) => s.tabToNewPane)
  const movePane = useStone((s) => s.movePane)
  const mergePane = useStone((s) => s.mergePane)
  const setPaneDrag = useStone((s) => s.setPaneDrag)

  const [zone, setZone] = useState<Zone | null>(null)

  // A pane dragged onto itself has nowhere to go, so it gets no target at all.
  if (!drag || (drag.kind === 'pane' && drag.pane === paneIndex)) return null

  /*
   * Splitting is off when it would need a fourth column. A tab that is the last
   * one in its pane is exempt: the pane it leaves closes behind it, so the row
   * ends up exactly as wide as it started.
   */
  const lastOfItsPane = drag.kind === 'tab' && (panes[drag.pane]?.tabs.length ?? 0) <= 1
  const canSplit = drag.kind === 'pane' || gridCanSplit(panes, 'right') || lastOfItsPane

  const resolve = (event: DragEvent<HTMLElement>): Zone => {
    const next = zoneAt(event)
    return next !== 'center' && !canSplit ? 'center' : next
  }

  const drop = (event: DragEvent<HTMLElement>): void => {
    event.preventDefault()
    const where = resolve(event)
    setZone(null)
    setPaneDrag(null)

    if (drag.kind === 'pane') {
      if (where === 'center') mergePane(drag.pane, paneIndex)
      else movePane(drag.pane, where === 'left' ? paneIndex : paneIndex + 1)
      return
    }

    const from = { pane: drag.pane, tabId: drag.tabId }
    if (where === 'center') {
      moveTab(from, {
        pane: paneIndex,
        index: panes[paneIndex]?.tabs.length ?? 0
      })
    } else {
      tabToNewPane(from, where === 'left' ? paneIndex : paneIndex + 1)
    }
    keysToFront()
  }

  return (
    <div
      className="panedrop"
      data-zone={zone ?? undefined}
      onDragOver={(event) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        setZone(resolve(event))
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setZone(null)
      }}
      onDrop={drop}
    >
      {zone && <div className="panedrop__hint" data-zone={zone} />}
    </div>
  )
}

function TabStrip({ paneIndex }: { paneIndex: number }) {
  const pane = useStone((s) => s.panes[paneIndex])
  const panes = useStone((s) => s.panes)
  const activePane = useStone((s) => s.activePane)
  const docs = useStone((s) => s.docs)
  const drag = useStone((s) => s.paneDrag)
  const focusTab = useStone((s) => s.focusTab)
  const closeTab = useStone((s) => s.closeTab)
  const closePane = useStone((s) => s.closePane)
  const splitPane = useStone((s) => s.splitPane)
  const moveTab = useStone((s) => s.moveTab)
  const closeOtherTabs = useStone((s) => s.closeOtherTabs)
  const keepTab = useStone((s) => s.keepTab)
  const closeTabsToRight = useStone((s) => s.closeTabsToRight)
  const focusPane = useStone((s) => s.focusPane)
  const setPaneDrag = useStone((s) => s.setPaneDrag)
  const newNote = useStone((s) => s.newNote)

  const [slot, setSlot] = useState<number | null>(null)
  const { menu, open: openMenu, close: closeMenu } = useContextMenu()
  const strip = useRef<HTMLDivElement>(null)
  const activeTab = useRef<HTMLDivElement>(null)

  // With more tabs than fit, the strip scrolls but shows no scrollbar — so a
  // tab activated from the palette or a shortcut could sit off-screen in its
  // own tab bar with nothing to say so.
  useEffect(() => {
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [pane?.active, pane?.tabs.length])
  useTabStrip(strip, pane?.tabs.length ?? 0, activeTab)

  if (!pane) return null

  const folders = tabFolders(panes.flatMap((p) => p.tabs.map((t) => ({ path: tabPath(t.relPath), name: tabLabel(t.relPath) }))))

  const tabMenu = (tabId: string, index: number): MenuItem[] => {
    const [closeKeys] = keysShown(
      COMMANDS.find((c) => c.id === 'close-tab')!,
      useStone.getState().settings?.keybindings ?? {}
    )
    const tab = pane.tabs[index]
    const relPath = tab?.relPath ?? ''
    const target = isDocTarget(relPath) ? docPathOf(relPath) : relPath
    return [
      ...(tab?.preview
        ? [
            {
              id: 'keep',
              label: 'Keep open',
              run: () => keepTab(paneIndex, tabId)
            }
          ]
        : []),
      {
        id: 'close',
        label: 'Close',
        keys: closeKeys,
        separated: tab?.preview,
        run: () => closeTab(paneIndex, tabId)
      },
      {
        id: 'close-others',
        label: 'Close others',
        disabled: pane.tabs.length < 2,
        run: () => closeOtherTabs(paneIndex, tabId)
      },
      {
        id: 'close-right',
        label: 'Close to the right',
        disabled: index >= pane.tabs.length - 1,
        run: () => closeTabsToRight(paneIndex, tabId)
      },
      {
        id: 'pin',
        label: tab?.pinned ? 'Unpin' : 'Pin',
        separated: true,
        run: () => setTabPinned(paneIndex, tabId, !tab?.pinned)
      },
      {
        id: 'split',
        label: 'Open in a new split',
        disabled: !gridCanSplit(panes, 'right'),
        // The tab stays, and its note opens beside its own split, as VS Code's Split Right (decision 665).
        run: () => {
          focusPane(paneIndex)
          splitPane('right', relPath)
        }
      },
      {
        id: 'copy-path',
        label: 'Copy path',
        icon: <IconCopy size={14} />,
        run: () => void navigator.clipboard.writeText(target)
      },
      {
        id: 'copy-link',
        label: 'Copy as a link',
        run: () => {
          // A tab shows a daily note as its date, which no link answers to (decision 205).
          const notes = useStone.getState().notes
          const note = notes.find((one) => one.relPath === relPath)
          void navigator.clipboard.writeText(`[[${note ? linkNameFor(note, notes) : tabLabel(relPath)}]]`)
        }
      },
      {
        id: 'reveal',
        label: 'Reveal in the file manager',
        icon: <IconFolder size={14} />,
        run: () => void window.stone.vault.revealInFolder(target)
      }
    ]
  }

  /** The gap the pointer is nearest, counted in tabs from the left. */
  const slotAt = (event: DragEvent<HTMLDivElement>): number => {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[data-tab]'))
    for (let i = 0; i < tabs.length; i++) {
      const rect = tabs[i].getBoundingClientRect()
      if (event.clientX < rect.left + rect.width / 2) return i
    }
    return tabs.length
  }

  const marker = (index: number) =>
    slot === index ? <span key={`slot-${index}`} className="tabstrip__slot" /> : null

  return (
    <div className="tabstrip" data-active={paneIndex === activePane}>
      <div
        className="tabstrip__tabs"
        ref={strip}
        role="tablist"
        aria-label="Open notes"
        onDragOver={(event) => {
          if (drag?.kind !== 'tab') return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
          setSlot(slotAt(event))
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setSlot(null)
        }}
        onDrop={(event) => {
          if (drag?.kind !== 'tab') return
          event.preventDefault()
          const index = slotAt(event)
          setSlot(null)
          setPaneDrag(null)
          moveTab({ pane: drag.pane, tabId: drag.tabId }, { pane: paneIndex, index })
          keysToFront()
        }}
      >
        {pane.tabs.map((tab, index) => (
          <Fragment key={tab.id}>
            {marker(index)}
            <div
              className="tab"
              data-tab
              ref={index === pane.active ? activeTab : undefined}
              draggable
              role="tab"
              aria-selected={index === pane.active}
              aria-label={tabAccessibleName({
                name: tabLabel(tab.relPath),
                folder: folders.get(tabPath(tab.relPath)),
                dirty: docs[tab.relPath]?.dirty,
                preview: tab.preview,
                pinned: tab.pinned
              })}
              data-tip={tabPath(tab.relPath)}
              data-preview={tab.preview || undefined}
              data-pinned={tab.pinned || undefined}
              data-deleted={docs[tab.relPath]?.deletedOnDisk || undefined}
              data-dragging={drag?.kind === 'tab' && drag.tabId === tab.id}
              // A second click on a preview tab is someone saying they are
              // staying, exactly as it is in an editor's tab strip.
              onDoubleClick={() => keepTab(paneIndex, tab.id)}
              onContextMenu={(event) => openMenu(event, tabMenu(tab.id, index))}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move'
                // Chromium wants *something* on the transfer or the drag never
                // starts; the payload everything reads is in the store.
                event.dataTransfer.setData('text/plain', tab.relPath)
                setPaneDrag({
                  kind: 'tab',
                  pane: paneIndex,
                  tabId: tab.id,
                  relPath: tab.relPath
                })
              }}
              onDragEnd={() => {
                setPaneDrag(null)
                setSlot(null)
              }}
              onMouseDown={(e) => {
                // Middle-click closes, the way it does everywhere else.
                if (e.button === 1) {
                  e.preventDefault()
                  closeTab(paneIndex, tab.id)
                }
              }}
            >
              <button
                type="button"
                className="tab__label truncate"
                tabIndex={index === pane.active ? 0 : -1}
                onClick={() => {
                  focusTab(paneIndex, index)
                  keysToFront()
                }}
                onKeyDown={(event) => {
                  // Arrow keys walk the strip, which is what `role="tablist"`
                  // promises and what the old `aria-selected`-on-a-div did not
                  // deliver.
                  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                  event.preventDefault()
                  const delta = event.key === 'ArrowRight' ? 1 : -1
                  const next = (index + delta + pane.tabs.length) % pane.tabs.length
                  focusTab(paneIndex, next)
                }}
              >
                {docs[tab.relPath]?.dirty && <span className="tab__dot" />}
                <span className="tab__name">{tabLabel(tab.relPath)}</span>
                {folders.has(tabPath(tab.relPath)) && <span className="tab__folder">{folders.get(tabPath(tab.relPath))}</span>}
              </button>
              {tab.pinned ? (
                <button
                  type="button"
                  className="tab__close tab__pin"
                  aria-label={`Unpin ${tabLabel(tab.relPath)}`}
                  onClick={() => setTabPinned(paneIndex, tab.id, false)}
                >
                  <IconPin size={11} />
                </button>
              ) : (
                <button
                  type="button"
                  className="tab__close"
                  aria-label={`Close ${tabLabel(tab.relPath)}`}
                  onClick={() => {
                    closeTab(paneIndex, tab.id)
                    keysToFront()
                  }}
                >
                  <IconX size={11} />
                </button>
              )}
            </div>
          </Fragment>
        ))}
        {marker(pane.tabs.length)}

        <Tip label="New note in a new tab">
          <button
            type="button"
            className="tabstrip__new"
            aria-label="New note in a new tab"
            onClick={() => void newNote(undefined, { pane: paneIndex, newTab: true })}
          >
            <IconPlus size={13} />
          </button>
        </Tip>
      </div>

      {menu && <ContextMenu state={menu} onClose={closeMenu} />}

      <div className="tabstrip__tools">
        {panes.length > 1 && (
          <div
            className="tabstrip__grip"
            draggable
            role="button"
            tabIndex={-1}
            aria-label="Drag to move this split"
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('text/plain', pane.id)
              setPaneDrag({ kind: 'pane', pane: paneIndex })
            }}
            onDragEnd={() => setPaneDrag(null)}
          >
            <IconGrip size={13} />
          </div>
        )}
        {/* Kept at the limit too, where a click says why it can't split (decision 124). */}
        <button
          type="button"
          className="btn btn--ghost btn--sm btn--icon"
          aria-label="Split the editor"
          title="Split the editor (⌥-click to split down)"
          // As VS Code's button: Alt splits down instead of to the right.
          onClick={(event) => {
            splitPane(event.altKey || !gridCanSplit(panes, 'right') ? 'down' : 'right')
            keysToFront()
          }}
        >
          <IconSplit size={14} />
        </button>
        {panes.length > 1 && (
          <button
            type="button"
            className="btn btn--ghost btn--sm btn--icon"
            aria-label="Close this pane"
            onClick={() => closePane(paneIndex)}
          >
            <IconX size={13} />
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * The seam between two panes. Dragging it trades width between exactly those
 * two, so the panes further along never move under the pointer; double-click
 * evens the whole row out again.
 */
export function Panes() {
  const panes = useStone((s) => s.panes)
  const activePane = useStone((s) => s.activePane)
  const drag = useStone((s) => s.paneDrag)
  const focusPane = useStone((s) => s.focusPane)
  const row = useRef<HTMLDivElement>(null)

  const renderPane = (index: number) => {
    const pane = panes[index]
    const tab = pane.tabs[pane.active]
    return (
      <div
        className="panes__pane"
        data-pane-index={index}
        style={{ flexGrow: pane.height ?? 1, flexBasis: 0 }}
        data-active={index === activePane}
        data-lifted={drag?.kind === 'pane' && drag.pane === index}
        onMouseDown={() => index !== activePane && focusPane(index)}
      >
        {pane.tabs.length > 0 && <TabStrip paneIndex={index} />}

        <div className="panes__body">
          {tab ? (
            isDocTarget(tab.relPath) ? (
              isTextFile(docPathOf(tab.relPath)) ? (
                <TextFilePane key={tab.relPath} absPath={docPathOf(tab.relPath)} />
              ) : (
                <DocumentPane
                  absPath={docPathOf(tab.relPath)}
                  paneIndex={index}
                  placeKey={tabPlaceKey(tab.id, tab.relPath)}
                />
              )
            ) : (
              <NoteView relPath={tab.relPath} paneIndex={index} tabId={tab.id} />
            )
          ) : (
            <StartPage />
          )}

          <DropZones paneIndex={index} />
        </div>
      </div>
    )
  }

  return (
    <div className="panes" ref={row} data-dragging={drag?.kind ?? undefined} data-split={panes.length > 1}>
      {columnsOf(panes).map((column, c) => (
        <Fragment key={column.column}>
          {c > 0 && <ColumnDivider index={c} row={row} />}
          <PaneColumn index={c} size={panes[column.panes[0]].size}>
            {(box) =>
              column.panes.map((index, k) => (
                <Fragment key={panes[index].id}>
                  {k > 0 && <RowDivider column={c} index={k} box={box} />}
                  {renderPane(index)}
                </Fragment>
              ))
            }
          </PaneColumn>
        </Fragment>
      ))}
    </div>
  )
}

/** One column of splits, stacked top to bottom. */
function PaneColumn({
  index,
  size,
  children
}: {
  index: number
  size: number
  children: (box: RefObject<HTMLDivElement | null>) => ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  return (
    <div className="panes__column" data-column={index} ref={box} style={{ flexGrow: size, flexBasis: 0 }}>
      {children(box)}
    </div>
  )
}
