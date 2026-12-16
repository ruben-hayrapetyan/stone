import { Facet, type EditorState, type Range, type Text } from '@codemirror/state'
import { Decoration, WidgetType, type EditorView } from '@codemirror/view'
import { languageFor, type CodeLanguage } from '@shared/code-langs'
import { kernelFor, notebookMode } from '@shared/code-kernels'
import { overwriteReturns } from '@shared/terminal-text'
import type { CodeRunResult, CodeSessionInfo } from '@shared/types'
import { describeError } from '../lib/errors'
import { useStone } from '../store'
import { createRunRoutes, movedRunKey } from '../lib/run-routes'
import { runsToDrop } from '../lib/kept-runs'
import { onNotesMoved } from '../lib/doc-moves'
import { revealDue, type OutputSeen } from '../lib/output-reveal'
import { inputRow } from './run-input'
import { copiedOutput, displayElement, hasCopyable } from './run-output'
import { createHeldOutput } from './held-output'
import { revealOutput } from './page-scroller'
import { fenceIdAt } from './fence-ids'
import { framed, quoteFrame } from './quote-frame'
import { runBatches, stopsRunAll } from './run-order'
import { FENCE_MARK, factsOf } from './line-facts'
import type { OutputChunk } from '@shared/output-html'
import { closesFence, fenceBodyLines, fenceOpening, type FenceOpening } from '@shared/fences'

/**
 * Running a fenced code block from inside the note.
 *
 * The output is deliberately *not* written back into the document. A note is a
 * file on disk that the user owns; a run is a transient thing they did to it,
 * and turning every run into an edit would mean a diff, a save, and a merge
 * conflict on every machine the vault syncs to. So results live here, in a
 * module-level map keyed by note and by which runnable block it is, and they
 * survive the widget being torn down and rebuilt on every keystroke — which is
 * what makes it possible to edit a block while it is still running.
 *
 * A note is a notebook by default, which is to say its blocks run into one
 * session per language and go on from one another: what the second block
 * declares, the fifth can use, without the second being run again. Main owns
 * the session and the counting; what is kept here is what the note has to
 * *show* for it — the `[3]` beside a block, and whether the block has been
 * edited since the session last saw it, which is the one thing a notebook can
 * be quietly wrong about.
 */

/** The note the editor is showing, for the run's working directory and key. */
export const notePathFacet = Facet.define<string, string>({
  combine: (values) => values[0] ?? ''
})

/** A piece of a block's output, as exports carry it too (decision 663). */
export type RunChunk = OutputChunk

export interface RunState {
  /**
   * `consent` is the one-time "this really does run programs" question.
   * `queued` is waiting for an earlier block in the same session, `starting`
   * is the session process coming up — a second, for a JVM.
   */
  status: 'idle' | 'consent' | 'queued' | 'starting' | 'running' | 'done'
  chunks: RunChunk[]
  /** The id main knows this run by, while it is running. */
  runId: string | null
  result: CodeRunResult | null
  /** A run that never started — no runner, no shell. */
  error: string | null
  /** What the consent panel will run once it is answered. */
  pending: RunRequest | null
  /**
   * The text that was actually run. A block edited since then has a result
   * that no longer describes it, and in a session that matters more than it
   * does anywhere else: the session still holds what the *old* text declared.
   */
  ranCode: string | null
  /** Which session this run belonged to, so its count can be retired with it. */
  notePath: string | null
  langId: string | null
  /**
   * What the block was last asked for. A diagram runs the same code through the
   * same consent and reports into the same bar, but it produces a figure in the
   * note rather than output under it, so the bar has to know which it is.
   */
  kind: RunKind
  /** A word about what a diagram did, where a run would have printed something. */
  message: string | null
  /**
   * Whether what the user types can reach the program: `open` for a block run
   * on its own, the whole time it runs; `reading` for a shell block in a
   * notebook, the whole time it runs; `asked` while a session block waits in
   * `input()`.
   */
  input: 'open' | 'reading' | 'asked' | null
}

export type RunKind = 'run' | 'diagram'

/** A block Run all runs, filed under its key before anything is asked. */
interface Keyed {
  key: string
  request: RunRequest
}

interface RunRequest {
  lang: string
  /** The language's id, which is what a session is keyed by. */
  langId: string
  code: string
  notePath: string
  /** Whether to ask for the note's shared session. */
  session: boolean
  kind: RunKind
  /**
   * The blocks a diagram has to run before this one, in the order they appear.
   *
   * A run joins the note's session and so already has whatever the blocks above
   * it declared; a diagram cannot — it needs a JShell of its own, built through
   * the API so the dumper can hold the objects rather than describe them. So
   * the blocks above are handed over and re-run in front of it, which is what
   * makes a block that only says `Board b = new CBoard(4);` drawable.
   *
   * Empty for a run, and for a note that is not a notebook: there, a block that
   * shares nothing with its neighbours should not be given their declarations.
   */
  prelude?: string[]
}

const IDLE: RunState = {
  status: 'idle',
  chunks: [],
  runId: null,
  result: null,
  error: null,
  pending: null,
  ranCode: null,
  notePath: null,
  langId: null,
  kind: 'run',
  message: null,
  input: null
}

/** Notes a user runs in one sitting, each with every block's output; the note run longest ago goes first. */
const MAX_KEPT_NOTES = 24

const runs = new Map<string, RunState>()
const listeners = new Map<string, Set<() => void>>()
/** Which block each run's output goes to; see `lib/run-routes` for why a finished run keeps its route. */
const routes = createRunRoutes()
/** Output not drawn yet: a program printing fast is drawn every so often, not once a line (decision 617). */
const held = createHeldOutput()
const OUTPUT_DRAWN_EVERY_MS = 50
let drawSoon: ReturnType<typeof setTimeout> | null = null

let seq = 0
let subscribed = false

export function runState(key: string): RunState {
  return runs.get(key) ?? IDLE
}

export function subscribeRun(key: string, fn: () => void): () => void {
  const set = listeners.get(key) ?? new Set<() => void>()
  set.add(fn)
  listeners.set(key, set)
  return () => {
    set.delete(fn)
    if (set.size === 0) listeners.delete(key)
  }
}

function emit(key: string): void {
  for (const fn of listeners.get(key) ?? []) fn()
}

/** The block's state with the output held for it taken in, so that nothing changes it before what came first. */
function takeHeld(key: string): RunState {
  const state = runState(key)
  const chunks = held.take(key, state.chunks)
  if (chunks === state.chunks) return state
  const taken = { ...state, chunks }
  runs.set(key, taken)
  return taken
}

function drawHeld(): void {
  drawSoon = null
  for (const key of held.keys()) patch(key, {})
}

function patch(key: string, next: Partial<RunState>): void {
  const state = { ...takeHeld(key), ...next }
  runs.delete(key)
  runs.set(key, state)
  emit(key)

  const kept = [...runs].map(([at, run]) => ({ key: at, busy: run.status === 'running' || run.status === 'queued' }))
  for (const dropped of runsToDrop(kept, MAX_KEPT_NOTES)) {
    runs.delete(dropped)
    emit(dropped)
  }
}

/**
 * A note moved in this window keeps its blocks' output, as its tabs keep its text, and then its sessions follow
 * it in main: in that order, the list of sessions that comes back never finds a run under a path now gone
 * (decision 169).
 */
onNotesMoved((move, moved) => {
  drawHeld()
  routes.move(moved)
  for (const [key, state] of [...runs]) {
    const to = movedRunKey(key, moved)
    if (to === key) continue
    runs.delete(key)
    runs.set(to, {
      ...state,
      notePath: state.notePath === null ? null : moved(state.notePath),
      pending: state.pending && { ...state.pending, notePath: moved(state.pending.notePath) }
    })
    emit(to)
  }
  void window.stone.code.moveSessions(move)
})

// ------------------------------------------------------------------ sessions

/**
 * The sessions main has open, so a block can say which one it belongs to and
 * offer to throw it away. Kept as a plain list rather than in the store: it
 * changes on every block run, and nothing outside this file wants it.
 */
let sessions: CodeSessionInfo[] = []
const sessionListeners = new Set<() => void>()

export function subscribeSessions(fn: () => void): () => void {
  sessionListeners.add(fn)
  return () => sessionListeners.delete(fn)
}

/** The live session for a note's language, or null when none is running. */
export function sessionFor(notePath: string, langId: string): CodeSessionInfo | null {
  return sessions.find((s) => s.notePath === notePath && s.langId === langId) ?? null
}

export function restartSession(notePath: string, langId: string | null): void {
  void window.stone.code.restartSession(notePath, langId)
}

/**
 * Takes the new list of sessions, and retires the run numbers of any that have
 * gone.
 *
 * The number beside a block is its place in a session's history, so when the
 * session is thrown away the number stops describing anything — a block still
 * offering `[2]` next to a jshell that has never seen it is exactly the kind of
 * quiet wrongness a notebook has to avoid. The output stays; only the claim
 * that the session ran it goes.
 */
function setSessions(next: CodeSessionInfo[]): void {
  const gone = sessions.filter(
    (was) => !next.some((now) => now.notePath === was.notePath && now.langId === was.langId)
  )
  sessions = next

  // Snapshotted first: `patch` re-inserts the entry it touches, which would
  // otherwise move it to the end of the map and have the loop meet it again.
  for (const session of gone) {
    for (const [key, state] of [...runs]) {
      if (state.notePath !== session.notePath || state.langId !== session.langId) continue
      if (state.result?.count == null) continue
      patch(key, { result: { ...state.result, count: null } })
    }
  }

  for (const fn of sessionListeners) fn()
}

/**
 * Output arrives from main as it is printed, addressed by run id. One listener
 * for the whole renderer, installed on the first run rather than at import, so
 * a vault with no code in it never registers it.
 */
function listen(): void {
  if (subscribed) return
  subscribed = true

  window.stone.code.onChunk(({ id, stream, text }) => {
    const key = routes.blockOf(id)
    if (!key) return
    held.hold(key, stream, text)
    drawSoon ??= setTimeout(drawHeld, OUTPUT_DRAWN_EVERY_MS)
  })

  window.stone.code.onDisplay(({ id, item }) => {
    const key = routes.blockOf(id)
    if (!key) return
    patch(key, { chunks: [...takeHeld(key).chunks, { stream: 'display', text: '', display: item }] })
  })

  // Where a run has got to before it has anything to print — queued behind an
  // earlier block, or waiting on a JVM. Without this a Java block looks frozen
  // for the second its session takes to come up.
  window.stone.code.onPhase(({ id, phase }) => {
    const key = routes.blockOf(id)
    if (!key) return
    const state = runState(key)
    if (state.runId !== id) return
    if (phase === 'input') patch(key, { status: 'running', input: 'asked' })
    else if (phase === 'listening') patch(key, { status: 'running', input: 'open' })
    else if (phase === 'reading') patch(key, { status: 'running', input: 'reading' })
    else patch(key, { status: phase, input: state.input === 'asked' ? null : state.input })
  })

  window.stone.code.onSessions(setSessions)
  void window.stone.code.sessions().then(setSessions)
}

async function launch(key: string, request: RunRequest): Promise<void> {
  if (request.kind === 'diagram') return await drawObjects(key, request)
  listen()
  const id = `run-${++seq}-${Date.now()}`
  routes.start(key, id)
  patch(key, {
    status: request.session ? 'queued' : 'running',
    chunks: [],
    runId: id,
    result: null,
    error: null,
    pending: null,
    ranCode: request.code,
    notePath: request.notePath,
    langId: request.langId,
    kind: 'run',
    message: null,
    input: null
  })

  try {
    const result = await window.stone.code.run({
      id,
      lang: request.lang,
      code: request.code,
      notePath: request.notePath || null,
      session: request.session
    })
    if (runState(key).runId === id) patch(key, { status: 'done', result, runId: null, input: null })
  } catch (err) {
    if (runState(key).runId === id) {
      patch(key, { status: 'done', error: (err as Error).message, runId: null, input: null })
    }
  }
}

/**
 * Start a run, or ask first.
 *
 * The question is asked once per machine and then remembered. It is worth
 * asking at all because a note is not always something the user wrote: the web
 * clipper files pages from the internet into the vault, and a fenced block in
 * one of those is a program by a stranger.
 */
export function startRun(key: string, request: RunRequest): void {
  const status = runState(key).status
  if (status === 'running' || status === 'queued' || status === 'starting') return
  if (useStone.getState().settings?.codeRunConfirmed) {
    void launch(key, request)
    return
  }
  patch(key, { status: 'consent', pending: request, chunks: [], result: null, error: null })
}

/** The rest of a Run all that waits on the one-time question asked at its first block (decision 153). */
const afterConsent = new Map<string, () => void>()

export function confirmRun(key: string): void {
  const pending = runState(key).pending
  if (!pending) return
  void useStone.getState().updateSettings({ codeRunConfirmed: true })
  void launch(key, pending)
  afterConsent.get(key)?.()
  afterConsent.delete(key)
}

export function dismissRun(key: string): void {
  afterConsent.delete(key)
  diagramTargets.delete(key)
  patch(key, { status: 'idle', pending: null })
}

export function stopRun(key: string): void {
  const id = runState(key).runId
  if (id) void window.stone.code.cancel(id)
}

/**
 * Sends a line the user typed to the running block, or ends its input on null,
 * and shows the line in the output where the program's prompt left off.
 */
export function sendInput(key: string, text: string | null): void {
  const state = runState(key)
  if (!state.runId || state.input === null) return
  patch(key, { input: text === null || state.input === 'asked' ? null : state.input })
  // Main sends the line back among the block's output, after what it held back and before the block's answer: added
  // here when main answered this call, a quick block's answer came first, as `got moremore` (decision 580).
  void window.stone.code.input(state.runId, text)
}

export function clearRun(key: string): void {
  held.take(key, [])
  runs.delete(key)
  emit(key)
}

/*
 * ------------------------------------------------------------- java objects
 *
 * Drawing what a Java block leaves in memory.
 *
 * The figure is not inferred from the source: main compiles the block, runs it
 * in a jshell session, and walks the objects that are really there — so two
 * variables that turned out to be one object come out as one box with two
 * arrows into it. What comes back is `boxes` source, the same fence a person
 * would have typed.
 *
 * Unlike a run, the result *is* written into the note. A run is something you
 * did to the file and a figure is part of it: it renders in the note, prints
 * with it, and survives being opened in another editor.
 */

/**
 * What marks a `boxes` block as this button's work, so the next press replaces
 * it rather than stacking a second figure under the first. `readSource` drops
 * `#` lines, so it costs the drawing nothing — and a figure the user has moved
 * or rewritten is no longer marked, and is left alone.
 */
const DIAGRAM_MARK = '# drawn from the Java block above'

/** Where a diagram should go, and what it belongs to, while the block runs. */
interface DiagramTarget {
  fence: RunnableFence
  view: EditorView
}

const diagramTargets = new Map<string, DiagramTarget>()

/**
 * The blocks a diagram has to stand on: the note's earlier blocks in the same
 * language, in the order they appear.
 *
 * A note that declares its types in one block and uses them in the next is the
 * ordinary shape of a lecture note, and it is the shape a session was built
 * for. The drawer has no session, so it is given the text instead. Only in a
 * notebook — where blocks are meant to go on from one another — and only the
 * same language, since that is what a session is keyed by.
 */
function preludeFor(fence: RunnableFence, view: EditorView): string[] {
  if (!notebookDoc(view.state.doc)) return []
  return runnableFences(view.state.doc)
    .filter((f) => f.index < fence.index && f.language.id === fence.language.id)
    .map((f) => f.code)
}

export function startDiagram(
  key: string,
  fence: RunnableFence,
  notePath: string,
  view: EditorView
): void {
  diagramTargets.set(key, { fence, view })
  startRun(key, {
    lang: fence.info,
    langId: fence.language.id,
    code: fence.code,
    notePath,
    session: false,
    kind: 'diagram',
    prelude: preludeFor(fence, view)
  })
}

async function drawObjects(key: string, request: RunRequest): Promise<void> {
  patch(key, {
    status: 'running',
    kind: 'diagram',
    chunks: [],
    runId: null,
    result: null,
    error: null,
    message: null,
    pending: null,
    ranCode: request.code,
    notePath: request.notePath,
    langId: request.langId
  })

  try {
    const source = await window.stone.code.javaObjects({
      code: request.code,
      prelude: request.prelude ?? [],
      notePath: request.notePath || null
    })
    patch(key, { status: 'done', message: writeDiagram(key, source) })
  } catch (err) {
    patch(key, { status: 'done', error: describeError(err) })
  }
}

/**
 * Put the figure under its block, and say what happened.
 *
 * The block is found again rather than trusted: running it took a second or two
 * and the note is live the whole time, so the line numbers taken when the
 * button was pressed may well have moved. Matching on the text is what makes an
 * edit *elsewhere* in the note harmless, and an edit to this block honest — a
 * figure of what the code used to be would be worse than none.
 */
function writeDiagram(key: string, source: string): string {
  const target = diagramTargets.get(key)
  diagramTargets.delete(key)
  if (!target || !target.view.dom.isConnected) {
    return 'Drawn, but the note had closed. Press Diagram again.'
  }

  const view = target.view
  const fences = runnableFences(view.state.doc)
  const same = fences[target.fence.index]
  const fence =
    same && same.code === target.fence.code
      ? same
      : fences.find((one) => one.code === target.fence.code)
  if (!fence) return 'The block changed while it was running, so the figure was not written.'

  const block = `\`\`\`boxes\n${DIAGRAM_MARK}\n${source.trim()}\n\`\`\``
  const range = diagramRange(view.state.doc, fence.endLine)
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: range.replacing ? block : `\n\n${block}` }
  })
  return range.replacing ? 'Figure redrawn below.' : 'Figure drawn below.'
}

/**
 * The span the figure occupies: the one this block drew last time, or the empty
 * point just after it.
 *
 * Only a `boxes` block carrying the marker is replaced. A figure the user wrote
 * themselves, or moved, is theirs — the second press writes a new one rather
 * than overwriting work Stone did not do.
 */
function diagramRange(doc: Text, endLine: number): { from: number; to: number; replacing: boolean } {
  let n = endLine + 1
  while (n <= doc.lines && doc.line(n).text.trim() === '') n++

  if (
    n < doc.lines &&
    /^\s*```\s*boxes\s*$/.test(doc.line(n).text) &&
    doc.line(n + 1).text.trim() === DIAGRAM_MARK
  ) {
    for (let close = n + 1; close <= doc.lines; close++) {
      if (/^\s*```\s*$/.test(doc.line(close).text)) {
        return { from: doc.line(n).from, to: doc.line(close).to, replacing: true }
      }
    }
  }

  const end = doc.line(endLine).to
  return { from: end, to: end, replacing: false }
}

// ------------------------------------------------------------ finding blocks

export interface RunnableFence {
  /** Which runnable block this is in the note, counting from the top. */
  index: number
  info: string
  language: CodeLanguage
  code: string
  startLine: number
  endLine: number
  /** How deep in quotes the block is: one in a callout is drawn in its tint (decision 664). */
  depth: number
}

function overrides(): Record<string, string> {
  return useStone.getState().settings?.codeRunners ?? {}
}

/**
 * Whether this note's blocks share a session.
 *
 * The vault's setting, unless the note's frontmatter says otherwise — a page of
 * unrelated snippets can keep every block to itself with `notebook: false`, and
 * one note can be a notebook in a vault where the setting is off. Read off the
 * head of the document rather than through the parser: this is asked on every
 * redraw, and the answer is always in the first few lines.
 */
export function notebookDoc(doc: Text): boolean {
  const setting = useStone.getState().settings?.codeNotebook ?? true
  if (doc.lines < 2 || doc.line(1).text.trim() !== '---') return setting

  for (let n = 2; n <= Math.min(doc.lines, 200); n++) {
    const text = doc.line(n).text
    if (text.trim() === '---') break
    const key = /^\s*notebook\s*:\s*(.*)$/i.exec(text)
    if (key) return notebookMode(setting, key[1].trim().replace(/^['"]|['"]$/g, ''))
  }
  return setting
}

/**
 * Every closed fence in the note whose language Stone can run.
 *
 * Fences are scanned from the top rather than from the viewport for the same
 * reason the live-preview scan is: a block half-scrolled off the screen is
 * still the same block, and the index it gets is what its output is filed
 * under. An unclosed fence at the end of the document is someone still typing,
 * and is not offered a button.
 */
export function runnableFences(doc: Text): RunnableFence[] {
  const table = overrides()
  const found: RunnableFence[] = []
  let open: FenceOpening | null = null
  let start = 0

  // Only the lines the facts mark as fences are read, not every line (decision 128).
  const facts = factsOf(doc)
  for (let n = 1; n <= doc.lines; n++) {
    if (!facts.is(n, FENCE_MARK)) continue
    const text = doc.line(n).text
    if (!open) {
      open = fenceOpening(text)
      start = n
      continue
    }
    // Only its own mark closes a block, so a `~~~` block may hold a ``` line (decision 239).
    if (!closesFence(text, open)) continue

    const { info, depth } = open
    open = null
    const language = languageFor(info, table)
    if (!language) continue
    const lines: string[] = []
    for (let i = start + 1; i < n; i++) lines.push(doc.line(i).text)
    const code = fenceBodyLines(doc.line(start).text, lines)
    found.push({
      index: found.length,
      info,
      language,
      code: code.join('\n'),
      startLine: start,
      endLine: n,
      depth
    })
  }

  return found
}

/**
 * What a block's run is filed under: the id its editor keeps for its opening line, so that its output stays with
 * it as blocks are added and removed above it (decision 154); where no editor keeps ids, its place in the note.
 */
export function fenceKey(notePath: string, fence: RunnableFence, state: EditorState | null): string {
  const id = state ? fenceIdAt(state, fence.startLine) : null
  return id === null ? `${notePath}#${fence.index}` : `${notePath}@${id}`
}

function requestFor(fence: RunnableFence, notePath: string, notebook: boolean): RunRequest {
  return {
    lang: fence.info,
    langId: fence.language.id,
    code: fence.code,
    notePath,
    // Main has the last word — it knows whether this particular block can join
    // a session — but there is no point asking for one the language has none of.
    session: notebook && kernelFor(fence.language.id) !== null,
    kind: 'run'
  }
}

/** ⇧⌘⏎ in a block: run the one the caret is in. */
export function runFenceAtCursor(view: EditorView): boolean {
  const notePath = view.state.facet(notePathFacet)
  const line = view.state.doc.lineAt(view.state.selection.main.head).number
  const fence = runnableFences(view.state.doc).find((f) => line >= f.startLine && line <= f.endLine)
  if (!fence) return false

  const key = fenceKey(notePath, fence, view.state)
  const state = runState(key).status
  if (state === 'running' || state === 'queued' || state === 'starting') stopRun(key)
  else startRun(key, requestFor(fence, notePath, notebookDoc(view.state.doc)))
  return true
}

/**
 * Run a run of blocks, in the order they appear in the note.
 *
 * This is the other half of what a notebook is for: a note reopened tomorrow
 * has a session that no longer exists, and "run everything down to here" is
 * how it is brought back. Blocks next to each other in one session are fired
 * together — main queues them and runs them in order, which leaves every
 * block's Stop button working while it waits — and a run of another language
 * waits for the one above it; a block that does not succeed stops the rest
 * (`run-order`).
 */
export function runFences(view: EditorView, scope: 'all' | 'above'): number {
  const notePath = view.state.facet(notePathFacet)
  const notebook = notebookDoc(view.state.doc)
  const line = view.state.doc.lineAt(view.state.selection.main.head).number
  const fences = runnableFences(view.state.doc).filter(
    (fence) => scope === 'all' || fence.endLine <= line
  )
  if (fences.length === 0) return 0

  // Filed now: by the time a question is answered the note may have moved under them.
  const keyed = fences.map((fence) => ({ key: fenceKey(notePath, fence, view.state), request: requestFor(fence, notePath, notebook) }))
  const batches = runBatches(keyed, ({ request }) => (request.session ? request.langId : null))
  // The consent question is about running code at all, not about this block, so
  // it is asked once and the rest wait for the answer rather than stacking up
  // five copies of the same panel.
  if (!useStone.getState().settings?.codeRunConfirmed) {
    const [first] = keyed
    startRun(first.key, first.request)
    // Launched without asking again: the answer is being saved, and is not in the settings yet. The first block was
    // launched by the answer, so it is waited for, not started again.
    afterConsent.set(first.key, () => {
      void runInOrder(batches, (key, request) => {
        if (runState(key).status === 'idle' || runState(key).status === 'done') void launch(key, request)
      })
    })
    return 1
  }

  void runInOrder(batches, startRun)
  return fences.length
}

async function runInOrder(batches: Keyed[][], start: (key: string, request: RunRequest) => void): Promise<void> {
  for (const batch of batches) {
    for (const { key, request } of batch) start(key, request)
    const ends = await Promise.all(batch.map(({ key }) => runEnd(key)))
    if (ends.some(stopsRunAll)) return
  }
}

/** A block's state once its run has ended, or once it is not running, as after the consent question is put by. */
function runEnd(key: string): Promise<RunState> {
  return new Promise((resolve) => {
    const ended = (): boolean => {
      const state = runState(key)
      if (state.status !== 'done' && state.status !== 'idle') return false
      resolve(state)
      return true
    }
    if (ended()) return
    const unsubscribe = subscribeRun(key, () => {
      if (ended()) unsubscribe()
    })
  })
}

/** The languages a note has live sessions for, for the restart command. */
export function noteSessions(notePath: string): CodeSessionInfo[] {
  return sessions.filter((session) => session.notePath === notePath)
}

// ------------------------------------------------------------------- widget

function button(
  label: string,
  cls: string,
  onClick: () => void,
  title?: string,
  disabled = false
): HTMLButtonElement {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = cls
  el.textContent = label
  el.disabled = disabled
  if (title) el.title = title
  // Without this the editor takes the mousedown, moves the caret into the
  // block and re-renders the widget out from under the click.
  el.addEventListener('mousedown', (event) => event.preventDefault())
  el.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    onClick()
  })
  return el
}

function duration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}

/** The right-hand half of the bar: what happened, in a few words. */
function statusOf(state: RunState): { text: string; bad: boolean } {
  // A diagram prints nothing and leaves no exit code: everything it has to say
  // is one line, and the figure it wrote is the rest of the answer.
  if (state.kind === 'diagram') {
    if (state.status === 'running') {
      return { text: 'Running the block and drawing it…', bad: false }
    }
    if (state.error) return { text: state.error, bad: true }
    return { text: state.message ?? '', bad: false }
  }
  if (state.status === 'queued') return { text: 'Waiting for the block above…', bad: false }
  if (state.status === 'starting') return { text: 'Starting the session…', bad: false }
  if (state.status === 'running') return { text: state.input === 'asked' ? 'Waiting for input…' : 'Running…', bad: false }
  if (state.error) return { text: state.error, bad: true }

  const result = state.result
  if (!result) return { text: '', bad: false }
  if (result.timedOut) return { text: `Stopped at the time limit · ${duration(result.ms)}`, bad: true }
  if (result.cancelled) return { text: `Stopped · ${duration(result.ms)}`, bad: false }
  if (result.signal) return { text: `Killed by ${result.signal} · ${duration(result.ms)}`, bad: true }
  if (result.code !== 0) return { text: `Exit ${result.code} · ${duration(result.ms)}`, bad: true }
  return { text: `Done · ${duration(result.ms)}`, bad: false }
}

class RunWidget extends WidgetType {
  private unsubscribe: (() => void)[] = []

  constructor(
    readonly key: string,
    readonly fence: RunnableFence,
    readonly notePath: string,
    readonly notebook: boolean
  ) {
    super()
  }

  eq(other: RunWidget): boolean {
    return (
      other.key === this.key &&
      other.notePath === this.notePath &&
      other.notebook === this.notebook &&
      other.fence.info === this.fence.info &&
      other.fence.code === this.fence.code
    )
  }

  get estimatedHeight(): number {
    return 30
  }

  toDOM(view: EditorView): HTMLElement {
    const root = document.createElement('div')
    root.className = 'cm-block cm-run'

    const bar = document.createElement('div')
    bar.className = 'cm-run__bar'
    const aside = document.createElement('div')
    aside.className = 'cm-run__note'
    const output = document.createElement('pre')
    output.className = 'cm-run__out'
    const consent = document.createElement('div')
    consent.className = 'cm-run__consent'
    const input = inputRow(this.key)
    root.append(bar, aside, output, input.root, consent)

    let seen: OutputSeen | null = null
    const render = (): void => {
      const state = runState(this.key)
      const busy =
        state.status === 'running' || state.status === 'queued' || state.status === 'starting'
      bar.replaceChildren()

      // A diagram is the same block running, so it holds the same button — but
      // it is not stoppable from here and pressing Run while it works would ask
      // the same code to run twice over.
      const drawing = busy && state.kind === 'diagram'
      bar.appendChild(
        button(
          busy && !drawing ? 'Stop' : 'Run',
          'cm-run__go',
          () => {
            if (busy) stopRun(this.key)
            else startRun(this.key, requestFor(this.fence, this.notePath, this.notebook))
          },
          undefined,
          drawing
        )
      )

      // Java, and only Java: the figure comes from a jshell session holding the
      // block's own objects, which no other language here can offer.
      if (this.fence.language.id === 'java') {
        bar.appendChild(
          button(
            drawing ? 'Drawing…' : 'Diagram',
            'cm-run__act cm-run__act--lead',
            () => startDiagram(this.key, this.fence, this.notePath, view),
            'Run the block and draw the objects it leaves behind as a figure under it.',
            busy
          )
        )
      }

      // The language is not named here: the bar at the top of the block already says it.

      // The count is the notebook's one piece of essential bookkeeping: it says
      // this block has been through the session, and in what order relative to
      // the others. A block whose text has changed since shows it struck
      // through, because the session is still holding what the old text did.
      const count = state.result?.count ?? null
      if (count !== null) {
        const chip = document.createElement('span')
        const stale = state.ranCode !== null && state.ranCode !== this.fence.code
        chip.className = stale ? 'cm-run__count cm-run__count--stale' : 'cm-run__count'
        chip.textContent = `[${count}]`
        chip.title = stale
          ? `Run ${count} in this note’s ${this.fence.language.label} session — but the block has been edited since, and the session still has what it declared before.`
          : `Run ${count} in this note’s ${this.fence.language.label} session.`
        bar.appendChild(chip)
      }

      const status = statusOf(state)
      if (status.text) {
        const el = document.createElement('span')
        el.className = status.bad ? 'cm-run__status cm-run__status--bad' : 'cm-run__status'
        el.textContent = status.text
        bar.appendChild(el)
      }

      // The text is put together when it is copied: joined on every draw, it cost a fast program's output squared.
      if (hasCopyable(state.chunks)) {
        const copied = (): string => overwriteReturns(copiedOutput(runState(this.key).chunks, output.children))
        bar.appendChild(button('Copy', 'cm-run__act', () => void navigator.clipboard.writeText(copied())))
      }
      if (state.status === 'done') {
        bar.appendChild(button('Clear', 'cm-run__act', () => clearRun(this.key)))
      }
      // Only offered where there is something to throw away, so a note of
      // ordinary blocks never grows a button about sessions.
      if (sessionFor(this.notePath, this.fence.language.id)) {
        bar.appendChild(
          button(
            'Restart',
            'cm-run__act',
            () => restartSession(this.notePath, this.fence.language.id),
            `Throw away this note’s ${this.fence.language.label} session, so the next block starts from nothing.`
          )
        )
      }

      // Why a block did not share the session, or what Stone called on its
      // behalf. Rare, and worth a line of its own when it happens.
      const note = state.result?.note ?? null
      aside.textContent = note ?? ''
      aside.hidden = note === null

      // Only ever appended to: the last chunk is the one that grows, and
      // rebuilding the pane on every write would lose the user's scroll.
      const bottom = output.scrollHeight - output.scrollTop - output.clientHeight < 24
      while (output.childElementCount > state.chunks.length) output.lastElementChild?.remove()
      state.chunks.forEach((chunk, i) => {
        let span = output.children[i] as HTMLElement | undefined
        if (chunk.display) {
          // Built once: a picture redrawn on every write would flicker, and a table would lose its scroll.
          if (span?.dataset.display === 'yes') return
          const figure = displayElement(chunk.display)
          if (span) span.replaceWith(figure)
          else output.appendChild(figure)
          return
        }
        if (!span || span.dataset.display === 'yes') {
          const fresh = document.createElement('span')
          if (span) span.replaceWith(fresh)
          else output.appendChild(fresh)
          span = fresh
        }
        span.className = chunk.stream === 'err' ? 'cm-run__err' : chunk.stream === 'in' ? 'cm-run__in' : 'cm-run__stdout'
        // Shown as a terminal shows it; the text kept is as printed, since a write after a return lands at the
        // column the return left, which the shown text no longer knows.
        const shown = overwriteReturns(chunk.text)
        if (span.textContent !== shown) span.textContent = shown
      })
      output.hidden = state.chunks.length === 0
      if (bottom) output.scrollTop = output.scrollHeight

      const now = { shown: !output.hidden, done: state.status === 'done', output: state.chunks }
      if (revealDue(seen, now)) revealOutput(view, bar, output)
      seen = now
      input.update(state)

      consent.replaceChildren()
      consent.hidden = state.status !== 'consent'
      if (state.status === 'consent') {
        const words = document.createElement('p')
        words.textContent =
          'This runs the block as a program on this computer, with your permissions, in the note’s folder. Run code you trust. Stone asks once.'
        const actions = document.createElement('div')
        actions.className = 'cm-run__actions'
        actions.append(
          button('Cancel', 'cm-run__act', () => dismissRun(this.key)),
          button('Run it', 'cm-run__go', () => confirmRun(this.key))
        )
        consent.append(words, actions)
      }
    }

    render()
    this.unsubscribe.push(subscribeRun(this.key, render), subscribeSessions(render))
    return root
  }

  destroy(): void {
    for (const off of this.unsubscribe) off()
    this.unsubscribe = []
  }

  ignoreEvent(): boolean {
    // The bar is buttons. Handing their clicks to the editor would move the
    // caret instead of pressing them.
    return true
  }
}

/**
 * A run bar under every runnable block.
 *
 * These are block widgets, so they have to come from the same state field the
 * rest of the block layer does — CodeMirror throws on a block decoration that
 * arrives from a view plugin, and takes the whole plugin down with it.
 */
export function runWidgetRanges(state: EditorState): Range<Decoration>[] {
  const notePath = state.facet(notePathFacet)
  const notebook = notebookDoc(state.doc)
  return runnableFences(state.doc).map((fence) => {
    const run = new RunWidget(fenceKey(notePath, fence, state), fence, notePath, notebook)
    // Under a block in a callout or a quote, the bar is in its tint or beside its bar (decision 664).
    const frame = quoteFrame(state.doc, fence.startLine, fence.endLine, fence.depth)
    const under = state.doc.line(fence.endLine).to
    return Decoration.widget({ widget: framed(run, frame), block: true, side: 1 }).range(under)
  })
}
