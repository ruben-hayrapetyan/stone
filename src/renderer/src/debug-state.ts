import { create } from 'zustand'
import type { EditorView } from '@codemirror/view'
import { blockAt, type CodeBlock } from '@shared/code-format'
import { toFileLine, toNoteLine, type VariableRow } from '@shared/debug-lines'
import { serverLanguageAt } from '@shared/lsp-docs'
import { useStone } from './store'
import { describeError } from './lib/errors'
import { notePathFacet } from './editor/run-code'
import { breakpointLines, showPausedAt } from './editor/breakpoints'

/**
 * The one block being debugged, as VS Code has one debug session: where it is
 * paused, what its frame holds, and what it has printed. Kept apart from the
 * main store, which would re-render the panes on every step.
 */

export type DebugAction = 'continue' | 'next' | 'stepIn' | 'stepOut' | 'stop'

export interface Debugging {
  id: string
  notePath: string
  block: CodeBlock
  status: 'starting' | 'running' | 'paused' | 'ended'
  /** The note's line the program is paused on, counted from 0; null when paused outside the block. */
  line: number | null
  fileLine: number | null
  frame: string
  variables: VariableRow[]
  output: string
  error: string | null
  stopped: boolean
}

export const useDebug = create<{ session: Debugging | null }>(() => ({ session: null }))

useDebug.subscribe(({ session }) => {
  const paused = session?.status === 'paused' && session.line !== null
  showPausedAt(paused ? { notePath: session.notePath, line: session.line as number } : null)
})

const patch = (id: string, change: Partial<Debugging>): void => {
  const session = useDebug.getState().session
  if (session?.id === id) useDebug.setState({ session: { ...session, ...change } })
}

export function debugBlockAtCaret(view: EditorView): void {
  const stone = useStone.getState()
  const lines = view.state.doc.toJSON()
  const caretLine = view.state.doc.lineAt(view.state.selection.main.head).number - 1
  const block = blockAt(lines, caretLine)
  const notePath = view.state.facet(notePathFacet)
  if (!block || !notePath) {
    stone.toast('Put the caret in a code block to debug it.', 'info')
    return
  }
  // Debugging runs the block, so it waits on the same yes as running one does.
  if (!stone.settings?.codeRunConfirmed) {
    stone.toast('Stone asks before it runs code from a note. Run a block once (Shift+Mod+Enter) and allow it, then debug.', 'info')
    return
  }
  const langId = serverLanguageAt(lines, caretLine) ?? block.lang
  const breakpoints = breakpointLines(view.state)
    .map((line) => toFileLine(block, line))
    .filter((line): line is number => line !== null)
  const id = crypto.randomUUID()
  useDebug.setState({
    session: { id, notePath, block, status: 'starting', line: null, fileLine: null, frame: '', variables: [], output: '', error: null, stopped: false }
  })
  window.stone.debug.start({ id, notePath, langId, code: block.body, breakpoints }).catch((error) => {
    useDebug.setState({ session: null })
    stone.toast(describeError(error), 'error')
  })
}

export function debugControl(action: DebugAction): void {
  const session = useDebug.getState().session
  if (!session || session.status === 'ended') return
  if (action !== 'stop' && session.status !== 'paused') return
  if (action === 'stop') patch(session.id, { stopped: true })
  void window.stone.debug.control({ id: session.id, action })
}

export function closeDebugger(): void {
  const session = useDebug.getState().session
  if (session && session.status !== 'ended') debugControl('stop')
  useDebug.setState({ session: null })
}

/** Started once from App. */
export function followDebugger(): () => void {
  return window.stone.debug.onEvent((event) => {
    const session = useDebug.getState().session
    if (!session || session.id !== event.id) return
    if (event.kind === 'paused') {
      const line = event.fileLine === null ? null : toNoteLine(session.block, event.fileLine)
      patch(event.id, { status: 'paused', line, fileLine: event.fileLine, frame: event.frame, variables: event.variables })
    } else if (event.kind === 'running') {
      patch(event.id, { status: 'running', line: null })
    } else if (event.kind === 'output') {
      patch(event.id, { output: (session.output + event.text).slice(-20_000) })
    } else {
      patch(event.id, { status: 'ended', line: null, error: event.error })
    }
  })
}
