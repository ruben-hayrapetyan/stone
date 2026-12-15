import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CanvasData, CanvasEdge, CanvasFile, CanvasNode, CanvasSide } from '@shared/types'
import { useStone, type TextRequest } from '../store'
import { removalMessage, removeCards, restoreCards } from '../lib/canvas-removal'
import { freeSpot, MIN_ZOOM, openingView } from '../lib/canvas-place'
import { IconLink, IconNote, IconTrash } from '../ui/icons'
import { NewBoardButton } from './NewBoardButton'
import { boardLabel } from './TreeBoardRow'
import { CanvasFilePicker } from './CanvasFilePicker'
import { webAddress } from '@shared/card-files'
import { cardTarget, fileCard, scrollsFurther } from '../lib/canvas-card'
import { cardNote } from '@shared/canvas-retarget'
import { boardChoiceLabel } from '@shared/board-links'
import { anchor, arrowEnds, bestSides, edgeMiddle, edgePath } from '../lib/canvas-edges'
import { carried, drawingOrder, movedTo, placesMoved, type Place } from '../lib/canvas-groups'
import { cardLabel } from '../lib/canvas-keys'
import { useCardKeys } from './canvas-card-keys'
import { CanvasNoteCard } from './CanvasNoteCard'
import { CanvasTextCard } from './CanvasTextCard'
import { boardFromDisk, canvasSaves } from '../canvas-saves'
import { fileVersions, onFileChanged } from '../file-changes'
import { isShownKind } from '@shared/attachments'
import { onBoardAsked, openingBoard, rememberBoard } from '../open-board'
import { useMissingFiles } from '../canvas-missing'

/**
 * The canvas.
 *
 * Notes and the calendar are both linear — one after another, or one day after
 * another. This is the surface for the thinking that is not: the shape of an
 * argument, how five notes relate, a plan laid out in space rather than in
 * order. It is the one place in Stone where position carries meaning.
 *
 * Nodes are DOM rather than a drawn canvas, unlike the graph screen. The graph
 * draws hundreds of identical dots and never needs to edit one, so a 2D context
 * wins; here every node is a card with text you type into and links you click,
 * and rebuilding text editing and hit-testing on top of a bitmap to save a few
 * hundred elements would be a bad trade. Edges are SVG underneath, because they
 * are the one thing DOM cannot draw well.
 *
 * The file is JSON Canvas, so a board made here opens in Obsidian and vice
 * versa. Anything in the file this editor does not understand — an unknown node
 * type, a colour it does not offer — is carried through a save untouched rather
 * than dropped.
 */

const GRID = 20
const MAX_ZOOM = 2.5

/** JSON Canvas presets. Index is what the format stores; the hex is ours. */
const PRESET_COLORS: Record<string, string> = {
  '1': '#ee6b6b',
  '2': '#e0a94a',
  '3': '#e3cf4a',
  '4': '#45c79a',
  '5': '#4fa8d8',
  '6': '#b07ce0'
}

function colorOf(node: CanvasNode | CanvasEdge): string | undefined {
  if (!node.color) return undefined
  return PRESET_COLORS[node.color] ?? node.color
}

const uid = (): string => Math.random().toString(36).slice(2, 10)

const SIDES: CanvasSide[] = ['top', 'right', 'bottom', 'left']

export function CanvasView() {
  const notes = useStone((s) => s.notes)
  const openNote = useStone((s) => s.openNote)
  const openTarget = useStone((s) => s.openTarget)
  const toast = useStone((s) => s.toast)
  const askText = useStone((s) => s.askText)
  // A file that is not a note opens in the system's app, as an embed's own card opens it.
  const openFile = (file: string): Promise<void> =>
    window.stone.attachments.open(file).then(
      () => undefined,
      (err: Error) => toast(err.message, 'error')
    )

  const [files, setFiles] = useState<CanvasFile[]>([])
  const [relPath, setRelPath] = useState<string | null>(null)
  const [data, setData] = useState<CanvasData>({ nodes: [], edges: [] })
  // A missing note's card is known from the notes; a PDF's or a board's is asked of the disk (decision 585).
  const missing = useMissingFiles(
    data.nodes.flatMap((node) => (node.type === 'file' && fileCard(node.file).kind !== 'note' ? [node.file] : []))
  )
  const [selected, setSelected] = useState<string[]>([])
  // An arrow is chosen alone, apart from the cards, as a file may give a card and an arrow one id (decision 573).
  const [chosenArrow, setChosenArrow] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)

  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 })
  const surfaceRef = useRef<HTMLDivElement>(null)

  /** Pointer gesture in flight, in canvas coordinates. */
  const drag = useRef<
    | { kind: 'pan'; startX: number; startY: number; originX: number; originY: number }
    | { kind: 'move'; ids: string[]; startX: number; startY: number; lead: Place; origins: Map<string, Place> }
    | { kind: 'resize'; id: string; startX: number; startY: number; w: number; h: number }
    | { kind: 'connect'; from: string; side: CanvasSide; x: number; y: number }
    | null
  >(null)
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null)

  // ------------------------------------------------------------ file access

  useEffect(() => {
    void window.stone.canvas
      .list()
      .then((list) => {
        setFiles(list)
        setRelPath((current) => current ?? openingBoard(list.map((file) => file.relPath)))
      })
      .catch(() => setFiles([]))
  }, [])

  // A link or Go to file asks for a board (decision 485).
  useEffect(() => onBoardAsked(setRelPath), [])
  // Come back to when the view is drawn again, where it showed the newest board (decision 582).
  useEffect(() => rememberBoard(relPath), [relPath])

  // Listed by the name it was given, where every new board was "Canvas" (decision 581).
  const showCreated = (created: string): void => {
    setFiles((f) => [{ relPath: created, name: boardLabel(created), mtime: Date.now() }, ...f])
    setRelPath(created)
  }

  // A picture saved over on disk is drawn anew, by an address that counts its changes (decision 460).
  const [, setFilesSeen] = useState(0)
  useEffect(
    () =>
      onFileChanged((changed) => {
        if (isShownKind(changed)) setFilesSeen((seen) => seen + 1)
      }),
    []
  )

  // The boards listed follow the disk: one added outside Stone was not offered until the view opened again, and one
  // deleted stayed offered (decision 459). Listed again only when a board comes or goes, not on every save's echo.
  useEffect(
    () =>
      onFileChanged((changed, gone) => {
        if (!/\.canvas$/i.test(changed) || files.some((file) => file.relPath === changed) !== gone) return
        void window.stone.canvas
          .list()
          .then(setFiles)
          .catch(() => undefined)
      }),
    [files]
  )

  useEffect(() => {
    if (!relPath) return
    // After what is held is written, so a board left and opened again shows its last change (decision 452); and only
    // while it is still the board asked for.
    let wanted = true
    void canvasSaves
      .flush()
      .then(() => window.stone.canvas.read(relPath))
      .then((next) => {
        if (!wanted) return
        boardFromDisk(relPath, next)
        setData(next)
        setSelected([])
        setChosenArrow(null)
        // Each board opens on its own cards: one switched to kept the last one's pan (decision 431).
        const surface = surfaceRef.current?.getBoundingClientRect()
        setView(surface ? openingView(next.nodes, surface) : { x: 0, y: 0, zoom: 1 })
      })
      .catch((err: Error) => toast(err.message, 'error'))
    return () => {
      wanted = false
    }
  }, [relPath, toast])

  // The board read again when its file changes on disk: a card a sync added was not shown, and the next change made
  // here wrote over it (decision 453). Not while a write of Stone's is still to land, which the read would undo; the
  // echo of Stone's own write reads back what is shown.
  useEffect(() => {
    if (!relPath) return
    return onFileChanged((changed, gone) => {
      if (gone || changed !== relPath || canvasSaves.busy(relPath)) return
      void window.stone.canvas
        .read(relPath)
        .then((next) => {
          if (canvasSaves.busy(relPath) || latest.current.relPath !== relPath) return
          boardFromDisk(relPath, next)
          if (JSON.stringify(next) !== JSON.stringify(latest.current.data)) setData(next)
        })
        .catch(() => undefined)
    })
  }, [relPath])

  const save = useCallback(
    (next: CanvasData) => {
      setData(next)
      // Dragging a node fires continuously; writing on every frame would put
      // hundreds of files a second through a sync client.
      if (relPath) canvasSaves.hold(relPath, next)
    },
    [relPath]
  )

  // A held write is written when the screen goes away; it was thrown away (decision 452).
  useEffect(() => () => void canvasSaves.flush(), [])

  // ------------------------------------------------------------ coordinates

  const toCanvas = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const box = surfaceRef.current?.getBoundingClientRect()
      if (!box) return { x: 0, y: 0 }
      return {
        x: (clientX - box.left - view.x) / view.zoom,
        y: (clientY - box.top - view.y) / view.zoom
      }
    },
    [view]
  )

  const nodesById = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data.nodes])

  // ---------------------------------------------------------------- editing

  const addNode = (node: CanvasNode): void => {
    save({ ...data, nodes: [...data.nodes, node] })
    setSelected([node.id])
    setChosenArrow(null)
  }

  /** Drop new cards in the middle of what the user is actually looking at. */
  const centre = (): { x: number; y: number } => {
    const box = surfaceRef.current?.getBoundingClientRect()
    if (!box) return { x: 0, y: 0 }
    return toCanvas(box.left + box.width / 2, box.top + box.height / 2)
  }

  /** A card's place near the middle of the view, clear of the cards already there. */
  const placeFor = (width: number, height: number, lift: number): { x: number; y: number } => {
    const { x, y } = centre()
    const wanted = { x: Math.round((x - width / 2) / GRID) * GRID, y: Math.round((y - lift) / GRID) * GRID, width, height }
    return freeSpot(data.nodes, wanted, 2 * GRID)
  }

  const addText = (): void => {
    const node: CanvasNode = { id: uid(), type: 'text', text: '', ...placeFor(250, 100, 40), width: 250, height: 100 }
    addNode(node)
    setEditing(node.id)
  }

  const addFile = (file: string): void => {
    addNode({ id: uid(), type: 'file', file, ...placeFor(280, 160, 60), width: 280, height: 160 })
    setPicking(false)
  }

  // The toast's Undo runs after later renders, so it reads the canvas as it is then.
  const latest = useRef({ relPath, data, save })
  latest.current = { relPath, data, save }

  // Asked for until it is a web address or dismissed; the board is read again after, as the question waits.
  const addWebPage = async (): Promise<void> => {
    const from = relPath
    let request: TextRequest = { title: 'Web page card', placeholder: 'example.org', confirmLabel: 'Add' }
    for (;;) {
      const answer = await askText(request)
      if (answer === null) return
      const url = webAddress(answer)
      if (url) {
        const now = latest.current
        if (now.relPath !== from) return
        const node: CanvasNode = { id: uid(), type: 'link', url, ...placeFor(280, 100, 40), width: 280, height: 100 }
        now.save({ ...now.data, nodes: [...now.data.nodes, node] })
        setSelected([node.id])
        return
      }
      request = { ...request, value: answer, error: 'That is not a web address, such as example.org.' }
    }
  }

  const remove = (): void => {
    if (!relPath) return
    const from = relPath
    const arrows = chosenArrow ? [chosenArrow] : []
    const { kept, removed } = removeCards(data, { cards: selected, arrows })
    setSelected([])
    setChosenArrow(null)
    if (removed.nodes.length === 0 && removed.edges.length === 0) return
    save(kept)
    const undo = (): void => {
      const now = latest.current
      if (now.relPath === from) return now.save(restoreCards(now.data, removed))
      void canvasSaves
        .flush()
        .then(() => window.stone.canvas.read(from))
        .then((onDisk) => window.stone.canvas.write(from, restoreCards(onDisk, removed)))
        .catch((err: Error) => toast(err.message, 'error'))
    }
    const arrowsRemoved = removed.edges.filter((edge) => arrows.includes(edge.id)).length
    toast(removalMessage(removed.nodes.length, arrowsRemoved), 'success', { label: 'Undo', run: undo })
  }

  const patchNode = (id: string, patch: Partial<CanvasNode>): void => {
    save({
      ...data,
      nodes: data.nodes.map((n) => (n.id === id ? ({ ...n, ...patch } as CanvasNode) : n))
    })
  }

  const setColor = (color: string | undefined): void => {
    const chosen = new Set(selected)
    save({
      nodes: data.nodes.map((n) => (chosen.has(n.id) ? ({ ...n, color } as CanvasNode) : n)),
      edges: data.edges.map((edge) => (edge.id === chosenArrow ? { ...edge, color } : edge))
    })
  }

  // ------------------------------------------------------------------- keys

  const keys = useCardKeys({ data, selected, setSelected, setChosenArrow, setView, save, surface: surfaceRef, step: GRID })

  // --------------------------------------------------------------- pointers

  const onPointerMove = (event: React.PointerEvent): void => {
    const gesture = drag.current
    if (!gesture) return

    if (gesture.kind === 'pan') {
      setView((v) => ({
        ...v,
        x: gesture.originX + (event.clientX - gesture.startX),
        y: gesture.originY + (event.clientY - gesture.startY)
      }))
      return
    }

    const point = toCanvas(event.clientX, event.clientY)

    if (gesture.kind === 'move') {
      const dx = point.x - gesture.startX
      const dy = point.y - gesture.startY
      setData((current) => ({
        ...current,
        nodes: current.nodes.map((n) => {
          const origin = gesture.origins.get(n.id)
          if (!origin) return n
          // The held card snaps to the grid, and the rest keep their places beside it (decision 326).
          return { ...n, ...movedTo(origin, gesture.lead, dx, dy, GRID) }
        })
      }))
      return
    }

    if (gesture.kind === 'resize') {
      const width = Math.max(120, Math.round((gesture.w + point.x - gesture.startX) / GRID) * GRID)
      const height = Math.max(60, Math.round((gesture.h + point.y - gesture.startY) / GRID) * GRID)
      setData((current) => ({
        ...current,
        nodes: current.nodes.map((n) => (n.id === gesture.id ? { ...n, width, height } : n))
      }))
      return
    }

    if (gesture.kind === 'connect') setGhost(point)
  }

  const onPointerUp = (event: React.PointerEvent): void => {
    const gesture = drag.current
    drag.current = null
    setGhost(null)
    if (!gesture) return

    if (gesture.kind === 'move' || gesture.kind === 'resize') {
      // The gesture mutated local state directly for smoothness; persist the
      // result once, at the end, rather than debouncing every frame. A click,
      // which moves nothing, writes nothing (third audit, canvas-views 6).
      setData((current) => {
        const changed =
          gesture.kind === 'move'
            ? placesMoved(gesture.origins, current.nodes)
            : current.nodes.some((n) => n.id === gesture.id && (n.width !== gesture.w || n.height !== gesture.h))
        if (changed) save(current)
        return current
      })
      return
    }

    if (gesture.kind === 'connect') {
      const target = (event.target as HTMLElement).closest('[data-node-id]')
      const toId = target?.getAttribute('data-node-id')
      if (!toId || toId === gesture.from) return
      const from = nodesById.get(gesture.from)
      const to = nodesById.get(toId)
      if (!from || !to) return
      const sides = bestSides(from, to)
      save({
        ...data,
        edges: [
          ...data.edges,
          {
            id: uid(),
            fromNode: gesture.from,
            fromSide: gesture.side,
            toNode: toId,
            toSide: sides.to
          }
        ]
      })
    }
  }

  const onWheel = (event: React.WheelEvent): void => {
    if (!event.ctrlKey && !event.metaKey) {
      const text = (event.target as HTMLElement).closest('.cnode__text, .cnode__editor')
      if (text instanceof HTMLElement && scrollsFurther(text, event.deltaY)) return
      setView((v) => ({ ...v, x: v.x - event.deltaX, y: v.y - event.deltaY }))
      return
    }
    // Zoom toward the pointer, so the thing under the cursor stays put.
    const box = surfaceRef.current?.getBoundingClientRect()
    if (!box) return
    const px = event.clientX - box.left
    const py = event.clientY - box.top
    setView((v) => {
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * (1 - event.deltaY / 500)))
      const scale = zoom / v.zoom
      return { zoom, x: px - (px - v.x) * scale, y: py - (py - v.y) * scale }
    })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      // A key pressed in a dialog, Settings over the board, is the dialog's: Backspace on its buttons deleted the
      // selected card (third audit, canvas-views 10).
      if (editing || useStone.getState().modalOpen()) return
      const el = event.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        keys.toBoardAfterRemoval(el?.classList.contains('cnode') ?? false)
        remove()
      }
      if (event.key === 'Escape') {
        setSelected([])
        setChosenArrow(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ----------------------------------------------------------------- render

  if (files.length === 0 && !relPath) {
    return (
      <div className="empty">
        <div className="empty__inner">
          <p className="empty__title">No canvases yet</p>
          <p className="empty__body">
            A canvas is a board you arrange yourself — notes, text, and the arrows between them.
            It saves as a <code>.canvas</code> file in your vault, in the open JSON Canvas format,
            so it opens in Obsidian too.
          </p>
          <NewBoardButton label="New canvas" primary onCreated={showCreated} />
        </div>
      </div>
    )
  }

  const selectedSet = new Set(selected)

  return (
    <div className="canvasview">
      <div className="canvasview__head">
        <select
          className="field"
          style={{ width: 200 }}
          value={relPath ?? ''}
          onChange={(e) => setRelPath(e.target.value)}
        >
          {files.map((file) => (
            <option key={file.relPath} value={file.relPath}>
              {boardChoiceLabel(file.relPath, files.map((other) => other.relPath))}
            </option>
          ))}
          {/* A board deleted or moved on disk while open stays shown, named so, as VS Code keeps an editor whose file
              went: the list named another board, and choosing that one did nothing (third audit, canvas-views 9). */}
          {relPath && !files.some((file) => file.relPath === relPath) && (
            <option value={relPath}>{`${relPath.replace(/^.*\//, '').replace(/\.canvas$/i, '')} (deleted)`}</option>
          )}
        </select>

        <NewBoardButton label="Canvas" onCreated={showCreated} />

        <div className="canvasview__tools">
          <button type="button" className="btn btn--sm" onClick={addText}>
            Text card
          </button>
          <button type="button" className="btn btn--sm" onClick={() => setPicking(true)}>
            <IconNote size={12} /> File card
          </button>
          <button type="button" className="btn btn--sm" onClick={() => void addWebPage()}>
            <IconLink size={12} /> Web page card
          </button>

          {(selected.length > 0 || chosenArrow) && (
            <>
              <div className="canvasview__swatches">
                <button
                  type="button"
                  className="swatch swatch--none"
                  aria-label="No colour"
                  onClick={() => setColor(undefined)}
                />
                {Object.entries(PRESET_COLORS).map(([key, hex]) => (
                  <button
                    key={key}
                    type="button"
                    className="swatch"
                    style={{ background: hex }}
                    aria-label={`Colour ${key}`}
                    onClick={() => setColor(key)}
                  />
                ))}
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--icon btn--sm"
                aria-label="Delete selection"
                onClick={remove}
              >
                <IconTrash size={13} />
              </button>
            </>
          )}

          <span className="canvasview__zoom">{Math.round(view.zoom * 100)}%</span>
        </div>
      </div>

      <div
        className="canvasview__surface"
        ref={surfaceRef}
        onWheel={onWheel}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerDown={(event) => {
          if (event.target !== event.currentTarget && !(event.target as HTMLElement).classList.contains('canvasview__world')) {
            return
          }
          setSelected([])
          setChosenArrow(null)
          setEditing(null)
          keys.leftWriting()
          drag.current = {
            kind: 'pan',
            startX: event.clientX,
            startY: event.clientY,
            originX: view.x,
            originY: view.y
          }
        }}
      >
        <div
          className="canvasview__world"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            backgroundSize: `${GRID * 2}px ${GRID * 2}px`
          }}
        >
          <svg className="canvasview__edges" aria-hidden="true">
            {data.edges.map((edge) => {
              const from = nodesById.get(edge.fromNode)
              const to = nodesById.get(edge.toNode)
              if (!from || !to) return null
              const guess = bestSides(from, to)
              const fromSide = edge.fromSide ?? guess.from
              const toSide = edge.toSide ?? guess.to
              const stroke = colorOf(edge) ?? 'var(--border-strong, var(--text-ghost))'
              const middle = edge.label ? edgeMiddle(anchor(from, fromSide), anchor(to, toSide), fromSide, toSide) : null
              const ends = arrowEnds(edge)
              const line = edgePath(anchor(from, fromSide), anchor(to, toSide), fromSide, toSide)
              return (
                <g key={edge.id} data-edge-id={edge.id} data-selected={edge.id === chosenArrow}>
                  <path
                    className="canvasview__edge"
                    d={line}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={2}
                    markerStart={ends.start ? 'url(#stone-arrow)' : undefined}
                    markerEnd={ends.end ? 'url(#stone-arrow)' : undefined}
                  />
                  {/* A wider, unseen stroke to click, as the drawn line is two pixels wide (decision 573). */}
                  <path
                    className="canvasview__edge-hit"
                    d={line}
                    onPointerDown={(event) => {
                      event.stopPropagation()
                      setSelected([])
                      setEditing(null)
                      setChosenArrow(edge.id)
                    }}
                  />
                  {middle && (
                    <text className="canvasview__edge-label" x={middle.x} y={middle.y}>
                      {edge.label}
                    </text>
                  )}
                </g>
              )
            })}

            {ghost && drag.current?.kind === 'connect' && (
              <path
                d={edgePath(
                  anchor(nodesById.get(drag.current.from)!, drag.current.side),
                  ghost,
                  drag.current.side,
                  'left'
                )}
                fill="none"
                stroke="var(--text-ghost)"
                strokeWidth={2}
                strokeDasharray="4 4"
              />
            )}

            <defs>
              <marker
                id="stone-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--text-ghost)" />
              </marker>
            </defs>
          </svg>

          {drawingOrder(data.nodes).map((node) => {
            const accent = colorOf(node)
            const card = node.type === 'file' ? fileCard(node.file) : null
            const note = node.type === 'file' && card?.kind === 'note' ? cardNote(notes, node.file) : undefined
            const part = node.type === 'file' && card?.kind === 'note' ? cardTarget(node.file, node.subpath) : null
            const open = (): void => {
              if (node.type === 'text') setEditing(node.id)
              if (part) void openTarget(part)
              else if (node.type === 'file' && card?.kind === 'note') void openNote(note?.relPath ?? node.file)
              else if (node.type === 'file' && card?.kind === 'canvas' && files.some((f) => f.relPath === node.file))
                setRelPath(node.file)
              else if (node.type === 'file') void openFile(node.file)
              // The address is a link a click is kept from following, so the window is not sent to the page;
              // nothing opened it (decision 322).
              else if (node.type === 'link')
                void window.stone.shell.openExternal(node.url).catch((err: Error) => toast(err.message, 'error'))
            }

            return (
              <div
                key={node.id}
                data-node-id={node.id}
                className={`cnode cnode--${node.type}`}
                data-selected={selectedSet.has(node.id)}
                role="group"
                aria-label={cardLabel(node)}
                tabIndex={node.id === keys.stop ? 0 : -1}
                onFocus={(event) => keys.focused(event, node)}
                onKeyDown={(event) => keys.pressed(event, node, open)}
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  height: node.height,
                  borderColor: accent,
                  boxShadow: accent ? `inset 3px 0 0 ${accent}` : undefined
                }}
                onPointerDown={(event) => {
                  if (editing === node.id) return
                  event.stopPropagation()
                  keys.leftWriting()
                  const additive = event.shiftKey
                  const ids = additive
                    ? [...new Set([...selected, node.id])]
                    : selectedSet.has(node.id)
                      ? selected
                      : [node.id]
                  setSelected(ids)
                  setChosenArrow(null)
                  const point = toCanvas(event.clientX, event.clientY)
                  // A group carries the cards inside it, as in Obsidian; its frame moved alone (decision 326).
                  const moving = carried(ids, data.nodes)
                  drag.current = {
                    kind: 'move',
                    ids,
                    startX: point.x,
                    startY: point.y,
                    lead: { x: node.x, y: node.y },
                    origins: new Map(
                      data.nodes.filter((n) => moving.includes(n.id)).map((n) => [n.id, { x: n.x, y: n.y }])
                    )
                  }
                }}
                onDoubleClick={open}
              >
                {node.type === 'text' && (
                  <CanvasTextCard
                    text={node.text}
                    editing={editing === node.id}
                    canvasPath={relPath}
                    onDone={(text) => {
                      setEditing(null)
                      patchNode(node.id, { text } as Partial<CanvasNode>)
                      keys.doneWriting(node.id)
                    }}
                  />
                )}

                {card && card.kind !== 'note' && (
                  <>
                    <div className="cnode__title truncate">{card.name}</div>
                    {node.type === 'file' && missing.has(node.file) ? (
                      <div className="cnode__excerpt">
                        {card.kind === 'canvas' ? 'This board' : 'This file'} is no longer in the vault.
                      </div>
                    ) : card.kind === 'picture' && (
                      <img
                        className="cnode__picture"
                        src={fileVersions.url(card.src, card.name)}
                        alt={card.name}
                        draggable={false}
                      />
                    )}
                  </>
                )}

                {node.type === 'file' && card?.kind === 'note' && (
                  <CanvasNoteCard file={note?.relPath ?? node.file} target={part} note={note} />
                )}

                {node.type === 'link' && (
                  <div className="cnode__text">
                    <a href={node.url} tabIndex={-1} onClick={(e) => e.preventDefault()}>
                      {node.url}
                    </a>
                  </div>
                )}

                {node.type === 'group' && <div className="cnode__title">{node.label ?? 'Group'}</div>}

                {/* Connection handles, one per side. */}
                {SIDES.map((side) => (
                  <button
                    key={side}
                    type="button"
                    // Taken by a drag alone, so not a stop for Tab (decision 618).
                    tabIndex={-1}
                    className={`cnode__port cnode__port--${side}`}
                    aria-label={`Connect from the ${side}`}
                    onPointerDown={(event) => {
                      event.stopPropagation()
                      drag.current = {
                        kind: 'connect',
                        from: node.id,
                        side,
                        x: node.x,
                        y: node.y
                      }
                      setGhost(toCanvas(event.clientX, event.clientY))
                    }}
                  />
                ))}

                <span
                  className="cnode__resize"
                  onPointerDown={(event) => {
                    event.stopPropagation()
                    const point = toCanvas(event.clientX, event.clientY)
                    drag.current = {
                      kind: 'resize',
                      id: node.id,
                      startX: point.x,
                      startY: point.y,
                      w: node.width,
                      h: node.height
                    }
                  }}
                />
              </div>
            )
          })}
        </div>
      </div>

      {picking && <CanvasFilePicker board={relPath} onPick={addFile} onClose={() => setPicking(false)} />}
    </div>
  )
}
