import { useEffect, useRef, useState } from 'react'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { findBar } from '../editor/find-bar'
import { closeBrackets } from '@codemirror/autocomplete'
import { pairContextForFile } from '@shared/pairs'
import { pairEditing } from '../editor/pair-keys'
import { LanguageDescription, bracketMatching, indentOnInput, syntaxHighlighting } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { codeHighlight } from '../editor/Editor'
import { fileGuides } from '../editor/code-guides'
import { docTarget, useStone } from '../store'
import { registerEditor, unregisterEditor } from '../editor/insert'
import { publishCursor } from '../editor/status-feed'
import { describeError } from '../lib/errors'

/** Saved this long after the last keystroke, as a note is. */
const SAVE_DELAY_MS = 500

/**
 * A code, data or plain-text file open in a pane, as VS Code opens one: line
 * numbers, colouring by the file's name, bracket colours and guides, saved as
 * you type. No live preview, no links: what is on disk is what is shown.
 */
export function TextFilePane({ absPath }: { absPath: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    let view: EditorView | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    let saved = ''

    const save = (): void => {
      if (timer) clearTimeout(timer)
      timer = null
      const text = view?.state.doc.toString()
      if (text === undefined || text === saved) return
      saved = text
      window.stone.files.write(absPath, text).catch((error: unknown) => useStone.getState().toast(describeError(error), 'error'))
    }

    void window.stone.files
      .read(absPath)
      .then(async (text) => {
        if (!alive || !host.current) return
        saved = text
        const language = new Compartment()
        view = new EditorView({
          parent: host.current,
          state: EditorState.create({
            doc: text,
            extensions: [
              lineNumbers(),
              highlightActiveLineGutter(),
              highlightActiveLine(),
              drawSelection(),
              history(),
              indentOnInput(),
              bracketMatching(),
              closeBrackets(),
              pairEditing(pairContextForFile(absPath.split('/').pop() ?? '')),
              highlightSelectionMatches(),
              findBar(),
              syntaxHighlighting(codeHighlight),
              fileGuides,
              language.of([]),
              keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
              EditorView.updateListener.of((update) => {
                // The status bar's line and column (decision 164).
                if (update.selectionSet || update.docChanged || update.focusChanged) publishCursor(docTarget(absPath), update.state)
                if (!update.docChanged) return
                if (timer) clearTimeout(timer)
                timer = setTimeout(save, SAVE_DELAY_MS)
              })
            ]
          })
        })
        // Known by its tab, so Go to file can put the keys in it and Go to line can move its caret (decision 161).
        registerEditor(docTarget(absPath), view)
        const found = LanguageDescription.matchFilename(languages, absPath.split('/').pop()!)
        if (found) {
          const support = await found.load()
          if (alive) view.dispatch({ effects: language.reconfigure(support) })
        }
      })
      .catch((error: unknown) => {
        if (alive) setProblem(describeError(error))
      })

    return () => {
      alive = false
      save()
      if (view) unregisterEditor(docTarget(absPath), view)
      view?.destroy()
    }
  }, [absPath])

  return (
    <div className="text-file">
      {problem ? <p className="text-file__problem">{problem}</p> : <div className="text-file__editor" ref={host} data-doc-key={docTarget(absPath)} />}
    </div>
  )
}
