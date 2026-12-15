import { create } from 'zustand'
import { leftToFields } from '@shared/chords'
import { useStone } from './store'
import type { CommandDef } from './commands'
import { chordFromEvent, formatChord } from './lib/keys'
import { firstKey, secondKey, type Bindings, type Waiting } from './lib/key-sequence'

/** True when the keystroke belongs to a field or the editor, not to a shortcut. */
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || !el.tagName) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

/** Commands that still work with a dialog open, because they manage dialogs. */
const ALWAYS_ALLOWED = new Set(['palette', 'settings', 'keyboard-shortcuts'])

/**
 * A dialog owns the keyboard while it is open, but for the commands that manage dialogs. The app menu waits too: on
 * macOS a ⌘ key the page leaves alone goes on to the menu bar, and ⌘W in Settings closed the tab behind it
 * (decision 629).
 */
export const heldByDialog = (command: CommandDef | null): boolean =>
  useStone.getState().modalOpen() && !(command && ALWAYS_ALLOWED.has(command.id))

/**
 * The pair takes over from what its first key opened: the palette for ⌘K, and, when no dialog was open at the first
 * key, whatever is open now, Go to file for ⌘P or New note for ⌘N (decision 633).
 */
function closeWhatFirstKeyOpened(calm: boolean): void {
  const s = useStone.getState()
  s.setPalette(false)
  if (!calm) return
  if (s.quickOpen !== null) s.setQuickOpen(null)
  if (s.textRequest !== null) s.resolveText(null)
  if (s.settingsOpen) s.setSettingsOpen(false)
  if (s.claudeOpen) s.setClaude(false)
}

/** What the window says between the two keys of a pair, or after a pair no shortcut has. */
const useChordNote = create<{ text: string | null }>(() => ({ text: null }))

/** VS Code says these in its status bar, which Stone hides by default, so they sit in a corner of their own. */
export function ChordNote() {
  const text = useChordNote((s) => s.text)
  return text ? (
    <div className="chord-note" role="status">
      {text}
    </div>
  ) : null
}

/**
 * Answers the window's key presses with the commands bound to them, a pair's
 * two keys included (decision 127). Returns what stops it.
 */
export function followKeys(bindings: Bindings<CommandDef>): () => void {
  let waiting: Waiting | null = null
  // Whether no dialog was open when the waiting pair's first key was pressed.
  let calm = false
  let fade: ReturnType<typeof setTimeout> | undefined

  const say = (text: string | null, forMs?: number): void => {
    clearTimeout(fade)
    useChordNote.setState({ text })
    if (forMs !== undefined) fade = setTimeout(() => useChordNote.setState({ text: null }), forMs)
  }

  const forget = (): void => {
    if (waiting === null) return
    waiting = null
    say(null)
  }

  // In the capture phase, before the editor or a field sees the key: the key
  // that finishes a pair, misses one or cancels it must not also be typed.
  const onSecondKey = (event: KeyboardEvent): void => {
    if (waiting === null) return
    const key = chordFromEvent(event)
    if (!key) return
    const was = waiting
    forget()
    const step = secondKey(bindings, was, key)
    if (step === null) return
    if (step.kind === 'run' && heldByDialog(step.command) && !(was.ownRan && calm)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (step.kind === 'miss') say(`${formatChord(step.keys)} is not a shortcut.`, 3000)
    if (step.kind !== 'run') return
    if (was.ownRan) closeWhatFirstKeyOpened(calm)
    step.command.run({ query: '' })
  }

  const onKey = (event: KeyboardEvent): void => {
    const key = chordFromEvent(event)
    if (!key) return
    const step = firstKey(bindings, key)
    if (step.kind === 'pass') return
    const own = step.kind === 'run' ? step.command : step.own

    // Without this, a chord pressed inside the Claude dialog toggled the sidebar
    // behind it and `Mod+Shift+E` split an editor the user could not see.
    if (heldByDialog(own)) return

    // A binding with no modifier is a letter someone might be typing, so text
    // fields and the editor keep it, all but the function keys, which type nothing.
    if (leftToFields(key) && isTyping(event.target)) return

    // The note's editor already acted on this key, so the app does not act on it
    // too: Mod+Shift+E inserted math and split the editor, Mod+[ outdented and went back.
    if (event.defaultPrevented && (event.target as HTMLElement | null)?.closest?.('.cm-editor')) return

    event.preventDefault()
    const wasCalm = !useStone.getState().modalOpen()
    own?.run({ query: '' })
    if (step.kind !== 'wait') return
    waiting = step.waiting
    calm = wasCalm
    if (own === null) say(`${formatChord(key)} was pressed. Waiting for the second key…`)
  }

  window.addEventListener('keydown', onSecondKey, true)
  window.addEventListener('keydown', onKey)
  // "Straight after" ends with anything else the person does.
  window.addEventListener('mousedown', forget, true)
  window.addEventListener('blur', forget)
  return () => {
    clearTimeout(fade)
    window.removeEventListener('keydown', onSecondKey, true)
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('mousedown', forget, true)
    window.removeEventListener('blur', forget)
  }
}
