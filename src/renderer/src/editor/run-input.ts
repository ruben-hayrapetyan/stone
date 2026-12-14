import type { RunState } from './run-code'
import { sendInput } from './run-code'
import { composing } from '../lib/composing'

/**
 * The line under a running block that types into the program, as a terminal
 * would: Enter sends what is typed with its newline, Ctrl+D (or the button)
 * ends the input. It is shown only while what is typed can reach the program,
 * and it is built once per block so focus and a half-typed line survive the
 * block's output arriving.
 */
export function inputRow(key: string): { root: HTMLElement; update: (state: RunState) => void } {
  const root = document.createElement('div')
  root.className = 'cm-run__input'
  root.hidden = true

  const field = document.createElement('input')
  field.type = 'text'
  field.className = 'cm-run__stdin'
  field.placeholder = 'Input for the program · Enter sends · Ctrl+D ends'
  field.setAttribute('aria-label', 'Input for the program')
  field.spellcheck = false

  const end = document.createElement('button')
  end.type = 'button'
  end.className = 'cm-run__act'
  end.textContent = 'End input'
  end.title = 'Tell the program there is no more input (Ctrl+D)'
  root.append(field, end)

  // A session block asks one line at a time and the row goes away between
  // asks; someone answering a run of prompts should not have to click back in.
  let answering = false
  // Where the keys were when the line took them, to give them back when it closes (decision 574).
  let tookFrom: HTMLElement | null = null

  const send = (text: string | null): void => {
    answering = document.activeElement === field
    sendInput(key, text)
    field.value = ''
  }

  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !composing(event)) {
      event.preventDefault()
      send(`${field.value}\n`)
    } else if (event.key === 'd' && event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      // As in a terminal: a half-typed line goes as it is, and on an empty line the input ends.
      send(field.value || null)
    }
  })
  // The editor would take the mousedown and move its caret into the block.
  end.addEventListener('mousedown', (event) => event.preventDefault())
  end.addEventListener('click', () => send(null))

  const update = (state: RunState): void => {
    const open = state.status === 'running' && state.input !== null
    const opening = open && root.hidden
    const closing = !open && !root.hidden
    // Read before the row hides, which can take the focus away with it.
    const hadKeys = document.activeElement === field
    root.hidden = !open
    // A program that asks takes the keys, as VS Code's input box does, or the answer is typed into the code
    // (decision 155); so does a shell block in a notebook, which reads for as long as it runs and does not say when
    // (decision 574). A block run on its own is only listening, and leaves the caret where it is.
    if (opening && (answering || state.input === 'asked' || state.input === 'reading')) {
      tookFrom ??= document.activeElement instanceof HTMLElement && !root.contains(document.activeElement)
        ? document.activeElement
        : null
      field.focus()
    }
    if (closing && state.status !== 'running') {
      if (hadKeys && tookFrom?.isConnected) tookFrom.focus()
      tookFrom = null
    }
    if (!open && state.status !== 'running') answering = false
  }

  return { root, update }
}
