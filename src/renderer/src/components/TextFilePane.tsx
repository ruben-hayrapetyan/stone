import { useEffect, useRef, useState } from 'react'
import { Annotation, Compartment, EditorState, Transaction } from '@codemirror/state'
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
import { readFromDisk, textFileSaves } from '../text-file-saves'
import { onFileChanged } from '../file-changes'
import { mirrorChange } from '../editor/store-sync'

/** A change read in from disk: it is the file already, and writing it back would only echo it. */
const fromDisk = Annotation.define<boolean>()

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

    // A change made to the file outside Stone is shown: one a sync or a formatter made was not, and the next
    // keystroke wrote over it (decision 457). Not while a write of Stone's is still to land, which the read would undo;
    // the echo of Stone's own write reads back what is shown.
    const offChange = onFileChanged((relPath, gone) => {
      if (gone || `${useStone.getState().vaultPath}/${relPath}` !== absPath || textFileSaves.busy(absPath)) return
      void window.stone.files
        .read(absPath)
        .then((text) => {
          if (!alive || !view || textFileSaves.busy(absPath)) return
          readFromDisk(absPath, text)
          const span = mirrorChange(view.state.doc.toString(), text)
          const annotations = [fromDisk.of(true), Transaction.addToHistory.of(false)]
          if (span) view.dispatch({ changes: span, annotations })
        })
        .catch(() => undefined)
    })

    void window.stone.files
      .read(absPath)
      .then(async (text) => {
        if (!alive || !host.current) return
        readFromDisk(absPath, text)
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
                // Saved 500 ms after the last keystroke, as a note is, and before a quit (decision 456).
                if (update.docChanged && !update.transactions.some((tr) => tr.annotation(fromDisk))) {
                  textFileSaves.hold(absPath, update.state.doc)
                }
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
      offChange()
      void textFileSaves.flush()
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
