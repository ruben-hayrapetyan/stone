import { useRef, useState } from 'react'
import { createBoard, newBoardProblem } from '../board-files'
import { inlineOutcome } from '../lib/note-name'
import { composing } from '../lib/composing'
import { describeError } from '../lib/errors'
import { useStone } from '../store'
import { IconPlus } from '../ui/icons'

/**
 * The canvas view's button for a new board, which asks its name in place before anything is written, as the tree asks
 * a new note's (decision 581). It made `Canvas.canvas`, then `Canvas 2.canvas`, without asking. A board made here goes
 * at the top of the vault, as before.
 */
export function NewBoardButton({
  label,
  primary = false,
  onCreated
}: {
  label: string
  primary?: boolean
  /** Where the board was made, for the view to list and show it. */
  onCreated: (relPath: string) => void
}) {
  const [naming, setNaming] = useState(false)
  if (!naming) {
    return (
      <button type="button" className={primary ? 'btn btn--primary' : 'btn btn--sm'} onClick={() => setNaming(true)}>
        <IconPlus size={primary ? 13 : 12} /> {label}
      </button>
    )
  }
  return <BoardNameField onDone={() => setNaming(false)} onCreated={onCreated} />
}

function BoardNameField({ onDone, onCreated }: { onDone: () => void; onCreated: (relPath: string) => void }) {
  const [value, setValue] = useState('')
  const finished = useRef(false)
  // Shown while typing, but an empty box is not yet a mistake.
  const problem = value.trim() === '' ? null : newBoardProblem('', value)

  const finish = (how: 'enter' | 'leave'): void => {
    if (finished.current) return
    const outcome = inlineOutcome(value, newBoardProblem('', value), how)
    if (outcome === 'stay') return
    // Enter takes the field away, and the blur that follows must not finish it twice.
    finished.current = true
    onDone()
    if (outcome === 'create') {
      createBoard('', value)
        .then(onCreated)
        .catch((err) => useStone.getState().toast(describeError(err), 'error'))
    }
  }

  return (
    <span className="canvasview__naming">
      <input
        className="field"
        aria-label="Name of the new board"
        aria-invalid={problem ? true : undefined}
        placeholder="Board name"
        autoFocus
        spellCheck={false}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => finish('leave')}
        onKeyDown={(event) => {
          if (composing(event.nativeEvent)) return
          if (event.key === 'Enter') {
            event.preventDefault()
            finish('enter')
          } else if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            finished.current = true
            onDone()
          }
        }}
      />
      {problem && (
        <span className="canvasview__naming-error" role="alert">
          {problem}
        </span>
      )}
    </span>
  )
}
