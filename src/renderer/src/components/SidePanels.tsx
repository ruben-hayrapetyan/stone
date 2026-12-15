import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import type { GraphData, Mention, NoteMeta, PropertyType } from '@shared/types'
import { linkFirstMention, mentionNames } from '@shared/mention-link'
import { linkedRows } from '@shared/link-lines'
import { missingPart, previewOf } from '@shared/link-preview'
import { treeLabel } from '../lib/tree-label'
import { headingsOf, shownHeadings } from '../lib/quick-query'
import { editorFor } from '../editor/insert'
import { isListValue, listFrontmatterKeys, setFrontmatterKey, setFrontmatterList } from '@shared/frontmatter'
import { RESERVED_KEYS } from '@shared/properties'
import { folderDefinedBy, homeFolder } from '@shared/folder-note'
import { useStone, type SidePanel } from '../store'
import { CodePanel } from './CodePanel'
import { DocsPanel } from './DocsPanel'
import { ProblemsPanel } from './ProblemsPanel'
import { OutgoingLinks } from './OutgoingLinks'
import { HistoryPanel } from './VersionsPanel'
import {
  IconBook,
  IconBraces,
  IconComment,
  IconGraph,
  IconHistory,
  IconLink,
  IconOutline,
  IconPlus,
  IconProperties,
  IconRelation,
  IconTrash,
  IconWarning,
  IconX
} from '../ui/icons'
import { describeError } from '../lib/errors'
import { PropertyValue } from './PropertyValue'
import { SuggestInput } from './SuggestInput'
import { FrontmatterFault } from './FrontmatterFault'
import { frontmatterFaultLine } from '@shared/problems'
import { composing } from '../lib/composing'

/**
 * The right-hand inspector.
 *
 * Nine panels over one note, switched by a rail of icons rather than stacked:
 * an outline and a backlink list and a property editor all visible at once
 * would each get a tenth of the height and none of them would be usable.
 *
 * The last two are about the note as a *program* rather than as a page — what
 * its code blocks declare, and the manual for the syntax that makes them work —
 * so they sit at the foot of the rail, under a rule.
 */

const PANELS: {
  id: SidePanel
  label: string
  icon: (p: { size?: number }) => ReactElement
  /** Draw a rule above this tab: the ones below it are about the note as code. */
  rule?: boolean
}[] = [
  { id: 'outline', label: 'Outline', icon: IconOutline },
  { id: 'backlinks', label: 'Links', icon: IconLink },
  { id: 'properties', label: 'Properties', icon: IconProperties },
  { id: 'relations', label: 'Relations', icon: IconRelation },
  { id: 'comments', label: 'Comments', icon: IconComment },
  { id: 'localgraph', label: 'Local graph', icon: IconGraph },
  { id: 'history', label: 'Versions', icon: IconHistory },
  { id: 'problems', label: 'Problems', icon: IconWarning },
  { id: 'code', label: 'Code', icon: IconBraces, rule: true },
  { id: 'docs', label: 'Docs', icon: IconBook }
]

// ---------------------------------------------------------------- relations

/**
 * Relations: the typed links this note is part of.
 *
 * Distinct from the Links panel, which answers "what mentions this?". A
 * relation answers "what mentions this, and as *what*?" — the frontmatter key
 * is the label on the edge. Both directions are shown, because the useful half
 * is usually the one nobody wrote: a project note never lists its own tasks,
 * and that incoming list is the thing you actually want when you open it.
 */
function RelationsPanel() {
  const relPath = useStone((s) => s.activeRelPath)
  const relations = useStone((s) => s.relations)
  const notes = useStone((s) => s.notes)
  const openNote = useStone((s) => s.openNote)

  const byPath = useMemo(() => new Map(notes.map((n) => [n.relPath, n])), [notes])

  const { outgoing, incoming } = useMemo(() => {
    const out = new Map<string, string[]>()
    const inc = new Map<string, string[]>()
    for (const edge of relations) {
      if (edge.from === relPath) out.set(edge.property, [...(out.get(edge.property) ?? []), edge.to])
      if (edge.to === relPath) inc.set(edge.property, [...(inc.get(edge.property) ?? []), edge.from])
    }
    return { outgoing: out, incoming: inc }
  }, [relations, relPath])

  if (!relPath) return <p className="panel__empty">Open a note to see its relations.</p>

  if (outgoing.size === 0 && incoming.size === 0) {
    return (
      <p className="panel__empty">
        No relations yet. Put a <code>[[link]]</code> in a frontmatter property — say{' '}
        <code>project: [[Website rebuild]]</code> — and both notes will show it here.
      </p>
    )
  }

  const group = (
    label: string,
    map: Map<string, string[]>,
    verb: string
  ): ReactElement | null => {
    if (map.size === 0) return null
    return (
      <>
        <div className="panel__section eyebrow">{label}</div>
        {[...map.entries()].map(([property, paths]) => (
          <div key={`${label}-${property}`} className="relgroup">
            <div className="relgroup__key">
              {verb} <b>{property}</b>
            </div>
            {[...new Set(paths)].map((path) => (
              <button
                key={path}
                type="button"
                className="panelrow"
                onClick={() => void openNote(path)}
              >
                <b className="truncate">{treeLabel(path)}</b>
                <span className="panelrow__sub truncate">{byPath.get(path)?.excerpt ?? ''}</span>
              </button>
            ))}
          </div>
        ))}
      </>
    )
  }

  return (
    <>
      {group('Points at', outgoing, 'via')}
      {group('Pointed at by', incoming, 'as their')}
    </>
  )
}

// ------------------------------------------------------------------ outline

function OutlinePanel({ note }: { note: NoteMeta | null }) {
  const docs = useStone((s) => s.docs)
  const relPath = useStone((s) => s.activeRelPath)

  /*
   * Headings come from the live buffer rather than the index. The indexed copy
   * only catches up after autosave and a reindex, which made the outline lag a
   * second behind the heading you had just typed.
   */
  const headings = useMemo(() => {
    const content = relPath ? docs[relPath]?.content : null
    // Read as the index reads them, so the Outline lists the same headings with the note open or closed.
    return shownHeadings(content ? headingsOf(content) : (note?.headings ?? []))
  }, [docs, relPath, note])

  if (headings.length === 0) {
    return <p className="panel__empty">Headings appear here as you write them.</p>
  }

  const shallowest = Math.min(...headings.map((h) => h.level))

  return (
    <div className="outline">
      {headings.map((heading) => (
        <button
          key={`${heading.line}-${heading.text}`}
          type="button"
          className="outline__row truncate"
          style={{ paddingLeft: 8 + (heading.level - shallowest) * 13 }}
          data-level={heading.level}
          onClick={() => {
            if (relPath) void useStone.getState().openNote(relPath, { line: heading.line })
          }}
        >
          {heading.text}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- backlinks

function LinksPanel() {
  const backlinks = useStone((s) => s.backlinks)
  const mentions = useStone((s) => s.mentions)
  const openNote = useStone((s) => s.openNote)
  const activeRelPath = useStone((s) => s.activeRelPath)
  const notes = useStone((s) => s.notes)
  const setDoc = useStone((s) => s.setDoc)
  const toast = useStone((s) => s.toast)

  const active = notes.find((n) => n.relPath === activeRelPath)
  const names = activeRelPath ? mentionNames(activeRelPath, active?.title ?? '', active?.aliases ?? []) : []

  /** The folder this note defines, when it is a folder note. */
  const defines = activeRelPath ? folderDefinedBy(activeRelPath) : null
  const [contents, mentioned] = useMemo(() => {
    if (defines === null) return [[] as NoteMeta[], backlinks]
    const inside: NoteMeta[] = []
    const rest: NoteMeta[] = []
    for (const source of backlinks) {
      ;(homeFolder(source.relPath) === defines ? inside : rest).push(source)
    }
    return [inside, rest]
  }, [backlinks, defines])

  // The line each backlink links from, asked for whenever the backlinks change.
  const [linked, setLinked] = useState<Mention[]>([])
  useEffect(() => {
    let current = true
    setLinked([])
    if (activeRelPath && backlinks.length > 0) {
      void window.stone.notes
        .linkedMentions(activeRelPath)
        .then((found) => current && setLinked(found))
        .catch(() => {})
    }
    return () => {
      current = false
    }
  }, [activeRelPath, backlinks])

  /**
   * Turn a plain mention into a real `[[wikilink]]` in the mentioning note. The
   * mention's text is cut for the panel, so the whole line is read here.
   */
  const link = async (relPath: string, line: number): Promise<void> => {
    const open = useStone.getState().docs[relPath]
    const content = open?.content ?? (await window.stone.notes.get(relPath))?.content ?? ''
    const next = linkFirstMention(content.split('\n')[line] ?? '', names)
    if (next === null) {
      toast('That mention could not be rewritten automatically.', 'error')
      return
    }
    try {
      if (open) {
        // Changed in the open text and written by its own save, as a property set from a view is (decision 129).
        // Written on disk as well, the save found the file changed and took this for a change made outside Stone,
        // keeping a conflict copy and saying so (decision 468).
        const lines = open.content.split('\n')
        lines[line] = next
        setDoc(relPath, lines.join('\n'))
        await useStone.getState().saveDoc(relPath)
      } else {
        await window.stone.notes.replaceLine(relPath, line, next)
      }
      await useStone.getState().refreshVault()
      if (activeRelPath) await openNote(activeRelPath)
      toast('Linked.', 'success')
    } catch (err) {
      toast(describeError(err), 'error')
    }
  }

  const row = (source: NoteMeta): ReactElement => (
    <button
      key={source.relPath}
      type="button"
      className="panelrow"
      onClick={() => void openNote(source.relPath)}
    >
      <b className="truncate">{treeLabel(source.relPath)}</b>
      <span className="panelrow__sub">{source.excerpt}</span>
    </button>
  )

  // Each line that links here, opening the note there; counted as listed (decision 432).
  const rows = linkedRows(mentioned, linked)

  /** A line that links here, opening its note at that line. */
  const lineRow = (source: NoteMeta, mention: Mention): ReactElement => (
    <button
      key={`${mention.relPath}:${mention.line}`}
      type="button"
      className="panelrow"
      onClick={() => void openNote(mention.relPath, { line: mention.line })}
    >
      <b className="truncate">{treeLabel(source.relPath)}</b>
      <span className="panelrow__sub">{mention.text}</span>
    </button>
  )

  return (
    <>
      {/*
       * On a folder note the folder's own contents arrive as backlinks — they
       * are linked to it by containment. Listing them as "mentions" would be a
       * lie about where that link came from, so they get their own section.
       */}
      {defines !== null && (
        <>
          <div className="panel__section eyebrow">
            {contents.length} inside this folder
          </div>
          {contents.length === 0 && <p className="panel__empty">This folder is empty.</p>}
          {contents.map(row)}
        </>
      )}

      <div className="panel__section eyebrow">
        {rows.length} linked {rows.length === 1 ? 'mention' : 'mentions'}
      </div>
      {rows.length === 0 && (
        <p className="panel__empty">Nothing links here yet.</p>
      )}
      {rows.map(({ source, line }) => (line ? lineRow(source, line) : row(source)))}

      <OutgoingLinks />

      <div className="panel__section eyebrow">
        {mentions.length} unlinked {mentions.length === 1 ? 'mention' : 'mentions'}
      </div>
      {mentions.length === 0 && (
        <p className="panel__empty">
          Notes that name this one without linking to it show up here.
        </p>
      )}
      {mentions.map((mention) => (
        <div key={`${mention.relPath}:${mention.line}`} className="panelrow panelrow--split">
          <button type="button" className="panelrow__main" onClick={() => void openNote(mention.relPath, { line: mention.line })}>
            <b className="truncate">{treeLabel(mention.relPath)}</b>
            <span className="panelrow__sub">{mention.text}</span>
          </button>
          <button
            type="button"
            className="btn btn--sm"
            data-tip="Turn this mention into a link"
            onClick={() => void link(mention.relPath, mention.line)}
          >
            Link
          </button>
        </div>
      ))}
    </>
  )
}

// --------------------------------------------------------------- properties

function PropertiesPanel() {
  const relPath = useStone((s) => s.activeRelPath)
  const docs = useStone((s) => s.docs)
  const setDoc = useStone((s) => s.setDoc)
  const schema = useStone((s) => s.properties)
  const fault = useStone((s) => s.notes.find((note) => note.relPath === relPath)?.frontmatterError ?? null)
  const openNote = useStone((s) => s.openNote)
  const [adding, setAdding] = useState(false)
  const [newKey, setNewKey] = useState('')
  // A property just named hands the keyboard to its value, as its name's field goes away (decision 177).
  const [valueToFocus, setValueToFocus] = useState<string | null>(null)
  useEffect(() => {
    if (valueToFocus === null) return
    document.getElementById(`prop-${valueToFocus}`)?.focus()
    setValueToFocus(null)
  }, [valueToFocus])

  const content = relPath ? docs[relPath]?.content : null
  if (!relPath || content == null) {
    return <p className="panel__empty">Open a note to edit its properties.</p>
  }
  if (fault) {
    const line = frontmatterFaultLine(content, fault)
    return <FrontmatterFault message={fault.message} line={line} onShow={() => void openNote(relPath, { line, keep: true })} />
  }

  const keys = listFrontmatterKeys(content).filter((k) => !RESERVED_KEYS.has(k))
  const typeOf = (key: string): PropertyType =>
    schema.find((p) => p.key === key)?.type ?? (isListValue(content, key) ? 'multi' : 'text')

  const setScalar = (key: string, value: string | null): void => {
    setDoc(relPath, setFrontmatterKey(content, key, value))
  }
  const setList = (key: string, values: string[]): void => {
    setDoc(relPath, setFrontmatterList(content, key, values))
  }

  const unusedKeys = schema.filter((p) => !keys.includes(p.key)).map((p) => p.key)

  return (
    <>
      <div className="panel__section eyebrow">Properties</div>

      {keys.length === 0 && (
        <p className="panel__empty">
          Properties are ordinary frontmatter keys. Add one and it becomes a column you can
          filter a view by.
        </p>
      )}

      <div className="props">
        {keys.map((key) => {
          const type = typeOf(key)
          const def = schema.find((p) => p.key === key)

          return (
            <div key={`${relPath}\n${key}`} className="props__row">
              <label className="props__key truncate" htmlFor={`prop-${key}`} data-tip={key}>
                {key}
              </label>

              <PropertyValue
                id={`prop-${key}`}
                name={key}
                type={type}
                def={def}
                content={content}
                setScalar={(value) => setScalar(key, value)}
                setList={(values) => setList(key, values)}
              />

              <button
                type="button"
                className="btn btn--ghost btn--sm btn--icon props__remove"
                aria-label={`Remove ${key}`}
                onClick={() => setScalar(key, null)}
              >
                <IconX size={12} />
              </button>
            </div>
          )
        })}
      </div>

      {adding ? (
        <div className="props__add">
          <SuggestInput
            className="field"
            autoFocus
            placeholder="Property name"
            value={newKey}
            options={unusedKeys}
            onValueChange={setNewKey}
            onKeyDown={(e) => {
              if (composing(e.nativeEvent)) return
              if (e.key === 'Enter' && newKey.trim()) {
                const named = newKey.trim().replace(/\s+/g, '-')
                // A name the note has already leads to that property; written empty, its value was gone
                // (third audit, canvas-views 17).
                if (!keys.includes(named)) setScalar(named, '')
                setNewKey('')
                setAdding(false)
                setValueToFocus(named)
              }
              if (e.key === 'Escape') {
                setNewKey('')
                setAdding(false)
              }
            }}
          />
        </div>
      ) : (
        <button type="button" className="btn btn--sm panel__add" onClick={() => setAdding(true)}>
          <IconPlus size={13} />
          Add a property
        </button>
      )}
    </>
  )
}

// ----------------------------------------------------------------- comments

function CommentsPanel() {
  const comments = useStone((s) => s.comments)
  const addComment = useStone((s) => s.addComment)
  const updateComment = useStone((s) => s.updateComment)
  const removeComment = useStone((s) => s.removeComment)
  const loadComments = useStone((s) => s.loadComments)
  const relPath = useStone((s) => s.activeRelPath)
  const [draft, setDraft] = useState('')

  useEffect(() => {
    void loadComments()
  }, [relPath, loadComments])

  // Comments written by a sync or another window are shown as they arrive, not when another note is opened (472).
  useEffect(
    () =>
      window.stone.comments.onChanged((vaultPath) => {
        if (vaultPath === useStone.getState().vaultPath) void loadComments()
      }),
    [loadComments]
  )

  if (!relPath) return <p className="panel__empty">Open a note to comment on it.</p>

  const open = comments.filter((c) => !c.resolved)
  const resolved = comments.filter((c) => c.resolved)

  const submit = (): void => {
    if (!draft.trim()) return
    // What is selected in the note becomes the quoted anchor. The editor's own selection, since typing
    // the comment has moved the page's selection into the comment box (decision 188).
    const view = editorFor(relPath)
    const { from, to } = view?.state.selection.main ?? { from: 0, to: 0 }
    const anchor = view ? view.state.sliceDoc(from, to).trim() : ''
    void addComment(anchor, draft)
    setDraft('')
  }

  return (
    <>
      <div className="panel__section eyebrow">
        {open.length} open {open.length === 1 ? 'comment' : 'comments'}
      </div>

      <div className="comment__compose">
        <textarea
          className="field comment__input"
          rows={3}
          placeholder="Select text in the note, then comment on it…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !composing(e.nativeEvent)) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <button type="button" className="btn btn--primary btn--sm" onClick={submit} disabled={!draft.trim()}>
          Comment
        </button>
      </div>

      {open.map((comment) => (
        <div key={comment.id} className="comment">
          {comment.anchor && <blockquote className="comment__anchor">{comment.anchor}</blockquote>}
          <p className="comment__body">{comment.body}</p>
          <div className="comment__foot">
            <span>{new Date(comment.createdAt).toLocaleDateString()}</span>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => void updateComment(comment.id, { resolved: true })}
            >
              Resolve
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm btn--icon"
              aria-label="Delete comment"
              onClick={() => void removeComment(comment.id)}
            >
              <IconTrash size={12} />
            </button>
          </div>
        </div>
      ))}

      {resolved.length > 0 && (
        <>
          <div className="panel__section eyebrow">{resolved.length} resolved</div>
          {resolved.map((comment) => (
            <div key={comment.id} className="comment comment--resolved">
              <p className="comment__body">{comment.body}</p>
              <div className="comment__foot">
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => void updateComment(comment.id, { resolved: false })}
                >
                  Reopen
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm btn--icon"
                  aria-label="Delete comment"
                  onClick={() => void removeComment(comment.id)}
                >
                  <IconTrash size={12} />
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </>
  )
}

// -------------------------------------------------------------- local graph

/**
 * The neighbourhood of the open note, laid out on a small circle rather than
 * simulated. At the sizes a side panel allows, a force layout spends its time
 * settling into what a ring would have given immediately.
 */
function LocalGraphPanel() {
  const graph = useStone((s) => s.localGraph)
  const relPath = useStone((s) => s.activeRelPath)
  const openNote = useStone((s) => s.openNote)
  const loadLocalGraph = useStone((s) => s.loadLocalGraph)

  useEffect(() => {
    void loadLocalGraph()
  }, [relPath, loadLocalGraph])

  if (!graph || graph.nodes.length <= 1) {
    return <p className="panel__empty">This note has no links yet.</p>
  }

  return <GraphRing graph={graph} centre={relPath} onOpen={(p) => void openNote(p)} />
}

function GraphRing({
  graph,
  centre,
  onOpen
}: {
  graph: GraphData
  centre: string | null
  onOpen: (relPath: string) => void
}) {
  const size = 240
  const middle = size / 2
  const others = graph.nodes.filter((n) => n.relPath !== centre)
  const radius = others.length > 8 ? 92 : 74

  const position = new Map<string, { x: number; y: number }>()
  if (centre) position.set(centre, { x: middle, y: middle })
  others.forEach((node, index) => {
    const angle = (index / others.length) * Math.PI * 2 - Math.PI / 2
    position.set(node.relPath, {
      x: middle + Math.cos(angle) * radius,
      y: middle + Math.sin(angle) * radius
    })
  })

  return (
    <svg className="localgraph" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Local graph">
      {graph.edges.map((edge, index) => {
        const a = position.get(edge.source)
        const b = position.get(edge.target)
        if (!a || !b) return null
        return (
          <line
            key={index}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            className="localgraph__edge"
          />
        )
      })}
      {graph.nodes.map((node) => {
        const point = position.get(node.relPath)
        if (!point) return null
        const isCentre = node.relPath === centre
        const label = treeLabel(node.relPath)
        return (
          <g
            key={node.relPath}
            className={`localgraph__node ${isCentre ? 'localgraph__node--centre' : ''}`}
            onClick={() => !isCentre && onOpen(node.relPath)}
          >
            <circle cx={point.x} cy={point.y} r={isCentre ? 7 : 4.5} />
            <title>{node.relPath.replace(/\.md$/i, '')}</title>
            <text x={point.x} y={point.y + (isCentre ? 20 : 16)} textAnchor="middle">
              {label.length > 16 ? `${label.slice(0, 15)}…` : label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

// ------------------------------------------------------------------- shell

export function SidePanels() {
  const panel = useStone((s) => s.sidePanel)
  const open = useStone((s) => s.panelOpen)
  const setSidePanel = useStone((s) => s.setSidePanel)
  const togglePanel = useStone((s) => s.togglePanel)
  const relPath = useStone((s) => s.activeRelPath)
  const notes = useStone((s) => s.notes)
  const note = useMemo(
    () => notes.find((n) => n.relPath === relPath) ?? null,
    [notes, relPath]
  )

  return (
    <div className={`inspector ${open ? '' : 'inspector--collapsed'}`}>
      <div className="inspector__rail">
        {PANELS.map(({ id, label, icon: Glyph, rule }) => (
          <button
            key={id}
            data-rule={rule ? true : undefined}
            type="button"
            className="inspector__tab"
            aria-pressed={open && panel === id}
            data-tip={label}
            aria-label={label}
            onClick={() => (open && panel === id ? togglePanel() : setSidePanel(id))}
          >
            <Glyph size={15} />
          </button>
        ))}
      </div>

      {open && (
        <div className="inspector__body">
          <div className="inspector__head">
            <span className="eyebrow">{PANELS.find((p) => p.id === panel)?.label}</span>
            <button
              type="button"
              className="btn btn--ghost btn--sm btn--icon"
              aria-label="Close panel"
              onClick={togglePanel}
            >
              <IconX size={13} />
            </button>
          </div>

          {/* Focusable from code alone, so F6 lands in a panel with nothing to press (decision 635). */}
          <div className="inspector__scroll" tabIndex={-1}>
            {panel === 'outline' && <OutlinePanel note={note} />}
            {panel === 'backlinks' && <LinksPanel />}
            {panel === 'properties' && <PropertiesPanel />}
            {panel === 'relations' && <RelationsPanel />}
            {panel === 'comments' && <CommentsPanel />}
            {panel === 'localgraph' && <LocalGraphPanel />}
            {panel === 'history' && <HistoryPanel />}
            {panel === 'code' && <CodePanel />}
            {panel === 'docs' && <DocsPanel />}
            {panel === 'problems' && <ProblemsPanel />}
          </div>
        </div>
      )}
    </div>
  )
}

/** A small floating card shown when a wikilink is hovered. */
export function HoverPreview({
  target,
  rect,
  onClose
}: {
  target: string
  rect: DOMRect
  onClose: () => void
}) {
  const [body, setBody] = useState<string | null>(null)
  const [title, setTitle] = useState(target)
  const card = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let live = true
    void window.stone.notes.resolveLink(target).then(async (hit) => {
      const note = hit && live ? await window.stone.notes.get(hit.relPath) : null
      if (!live) return
      // A link that reaches no note has nothing to show, and the card said "Loading…" for good (decision 257).
      if (!note) return onClose()
      // A link to a heading or block shows that part, as an embed of it does (decision 206).
      const preview = previewOf(note.content, note.title, target)
      setTitle(preview.title)
      setBody(preview.missing ? missingPart(target) : preview.body.slice(0, 600))
    })
    return () => {
      live = false
    }
  }, [target])

  // Keep the card on screen when the link sits near the bottom edge.
  const top = Math.min(rect.bottom + 8, window.innerHeight - 260)
  const left = Math.min(rect.left, window.innerWidth - 380)

  return (
    <div
      ref={card}
      className="hovercard"
      style={{ top, left }}
      onMouseLeave={onClose}
      role="tooltip"
    >
      <b className="hovercard__title truncate">{title}</b>
      <p className="hovercard__body">{body ?? 'Loading…'}</p>
    </div>
  )
}
