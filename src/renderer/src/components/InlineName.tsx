import { useRef, useState } from 'react'
import { inlineOutcome, renameOutcome } from '../lib/note-name'
import { IconBoard, IconFolder, IconNote } from '../ui/icons'
import { treeIndent } from '../lib/tree-indent'
import { composing } from '../lib/composing'

/**
 * A name box on a new row of the tree, where the note or folder will appear.
 *
 * The tree's own buttons asked for a name in a dialog over the whole window,
 * away from where the new item lands. As in VS Code, the name is now typed in
 * place. A name that can't be used says why under the box as it is typed;
 * Enter creates, Escape leaves nothing behind, and leaving the box creates a
 * good name and drops anything else.
 *
 * Given the name of an item already there, it renames that item in its own
 * row, starting from its name, selected to type over, as F2 does in VS Code.
 */
export function InlineName({
  kind,
  folder,
  depth,
  current,
  problemFor,
  onDone
}: {
  kind: 'note' | 'board' | 'folder'
  /** The folder it goes in, '' for the vault root. */
  folder: string
  depth: number
  /** The name of the item being renamed; absent for a new one. */
  current?: string
  problemFor: (raw: string) => string | null
  /** The name typed, or null when nothing should be made. */
  onDone: (name: string | null) => void
}) {
  const [value, setValue] = useState(current ?? '')
  const finished = useRef(false)
  // Shown while typing, but an empty box is not yet a mistake.
  const problem = value.trim() === '' ? null : problemFor(value)

  const finish = (how: 'enter' | 'leave'): void => {
    if (finished.current) return
    const now = problemFor(value)
    const outcome = current === undefined ? inlineOutcome(value, now, how) : renameOutcome(value, current, now, how)
    if (outcome === 'stay') return
    // Enter unmounts the box, and the blur that follows must not finish it twice.
    finished.current = true
    onDone(outcome === 'cancel' ? null : value)
  }

  return (
    <div data-folder-path={folder}>
      <div className="treerow treerow--naming" style={treeIndent(depth)}>
        <span className="treerow__twist" />
        <span className="treerow__icon">
          {kind === 'note' && <IconNote size={15} />}
          {kind === 'board' && <IconBoard size={15} />}
          {kind === 'folder' && <IconFolder size={14} />}
        </span>
        <input
          className="treerow__input"
          aria-label={current !== undefined ? `New name for ${current}` : `Name of the new ${kind}`}
          aria-invalid={problem ? true : undefined}
          autoFocus
          onFocus={(event) => event.target.select()}
          spellCheck={false}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => finish('leave')}
          onKeyDown={(event) => {
            // The tree moves between rows on arrows, Home and End; here they move the caret.
            if (!event.metaKey && !event.ctrlKey) event.stopPropagation()
            if (composing(event.nativeEvent)) return
            if (event.key === 'Enter') {
              event.preventDefault()
              finish('enter')
            } else if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              finished.current = true
              onDone(null)
            }
          }}
        />
      </div>
      {problem && (
        <p className="treerow__error" role="alert" style={{ marginLeft: 6 + depth * 14 + 18 }}>
          {problem}
        </p>
      )}
    </div>
  )
}
