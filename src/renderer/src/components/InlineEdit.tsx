import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import type { EditorView } from '@codemirror/view'
import { withSameEdges, wordDiff } from '@shared/word-diff'
import { useStone } from '../store'
import { activeEditor } from '../editor/insert'
import { describeError } from '../lib/errors'
import { composing } from '../lib/composing'

/**
 * Editing a selection with Claude in place, as VS Code's inline chat does:
 * say what to change, see the rewrite as a word diff beside the selection,
 * and accept it as one undoable change or throw it away.
 */

interface Editing {
  phase: 'asking' | 'working' | 'review'
  view: EditorView
  from: number
  to: number
  original: string
  proposed: string
  runId: string
  top: number
  left: number
}

const useInlineEdit = create<{ editing: Editing | null }>(() => ({ editing: null }))

const close = (): void => {
  const editing = useInlineEdit.getState().editing
  if (editing?.phase === 'working') void window.stone.claude.cancel(editing.runId)
  useInlineEdit.setState({ editing: null })
  editing?.view.focus()
}

export function startInlineEdit(): void {
  const view = activeEditor()
  const range = view?.state.selection.main
  if (!view || !range || range.empty) {
    useStone.getState().toast('Select the text to edit first.')
    return
  }
  const box = view.coordsAtPos(range.to) ?? view.coordsAtPos(range.from)
  useInlineEdit.setState({
    editing: {
      phase: 'asking',
      view,
      from: range.from,
      to: range.to,
      original: view.state.sliceDoc(range.from, range.to),
      proposed: '',
      runId: `edit-${Date.now()}`,
      top: (box?.bottom ?? 80) + 6,
      left: Math.max(12, box?.left ?? 80)
    }
  })
}

async function ask(instruction: string): Promise<void> {
  const editing = useInlineEdit.getState().editing
  if (!editing || !instruction.trim()) return
  useInlineEdit.setState({ editing: { ...editing, phase: 'working' } })
  try {
    const result = await window.stone.claude.run({ id: editing.runId, mode: 'edit', prompt: instruction, context: editing.original })
    const now = useInlineEdit.getState().editing
    if (now?.runId !== editing.runId) return
    useInlineEdit.setState({ editing: { ...now, phase: 'review', proposed: withSameEdges(editing.original, result.text) } })
  } catch (error) {
    if (useInlineEdit.getState().editing?.runId !== editing.runId) return
    useInlineEdit.setState({ editing: null })
    useStone.getState().toast(describeError(error), 'error')
  }
}

function accept(): void {
  const editing = useInlineEdit.getState().editing
  if (!editing || editing.phase !== 'review') return
  const { view, from, to, original, proposed } = editing
  useInlineEdit.setState({ editing: null })
  if (view.state.doc.length < to || view.state.sliceDoc(from, to) !== original) {
    useStone.getState().toast('The text changed while Claude was working, so nothing was replaced.')
    return
  }
  view.dispatch({ changes: { from, to, insert: proposed }, selection: { anchor: from, head: from + proposed.length }, userEvent: 'input.claude' })
  view.focus()
}

export function InlineEdit() {
  const editing = useInlineEdit((s) => s.editing)
  const [instruction, setInstruction] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const phase = editing?.phase ?? null

  useEffect(() => {
    if (phase !== 'asking') return
    setInstruction('')
    requestAnimationFrame(() => input.current?.focus())
  }, [phase])

  // Once asked, the keys belong to the edit wherever the focus is: Escape
  // throws it away and Mod+Enter takes it, before the editor hears either.
  useEffect(() => {
    if (phase !== 'working' && phase !== 'review') return
    const onKey = (event: KeyboardEvent): void => {
      if (composing(event)) return
      if (event.key === 'Escape') close()
      else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) accept()
      else return
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [phase])

  if (!editing) return null
  const mac = window.stone.platform === 'darwin'

  return (
    <div className="inline-edit" style={{ top: editing.top, left: editing.left }} role="dialog" aria-label="Edit with Claude">
      {editing.phase === 'asking' && (
        <input
          ref={input}
          className="field inline-edit__input"
          placeholder="Describe the change…"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          onKeyDown={(e) => {
            if (composing(e.nativeEvent)) return
            if (e.key === 'Enter') void ask(instruction)
            else if (e.key === 'Escape') close()
            else return
            e.preventDefault()
            e.stopPropagation()
          }}
        />
      )}
      {editing.phase === 'working' && (
        <div className="inline-edit__bar">
          <span className="inline-edit__working">Claude is rewriting the selection…</span>
          <button type="button" className="btn btn--sm btn--ghost" onClick={close}>
            Stop
          </button>
        </div>
      )}
      {editing.phase === 'review' && (
        <>
          <div className="inline-edit__diff">
            {wordDiff(editing.original, editing.proposed).map((part, i) =>
              part.kind === 'del' ? <del key={i}>{part.text}</del> : part.kind === 'ins' ? <ins key={i}>{part.text}</ins> : <span key={i}>{part.text}</span>
            )}
          </div>
          <div className="inline-edit__bar">
            <button type="button" className="btn btn--sm btn--primary" onClick={accept}>
              Accept <kbd>{mac ? '⌘' : 'Ctrl'}↵</kbd>
            </button>
            <button type="button" className="btn btn--sm btn--ghost" onClick={close}>
              Reject <kbd>Esc</kbd>
            </button>
          </div>
        </>
      )}
    </div>
  )
}
