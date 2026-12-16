import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { create } from 'zustand'
import { COMMANDS, buildKeymap, commandLabel, keysFor, type CommandDef, type CommandGroup } from '../commands'
import { ownKeysOf } from '../editor/user-keys'
import { chordFromEvent, formatChord } from '../lib/keys'
import { bindingMatches, clashText } from '../lib/keybinding-search'
import { reachable } from '../lib/key-sequence'
import { idWords } from '../lib/palette-rank'
import { useStone } from '../store'
import { IconPlus, IconX } from '../ui/icons'
import { listedOnce, withBinding } from '../lib/binding-list'

const GROUPS: CommandGroup[] = ['Navigation', 'Create', 'Note', 'Editor', 'App']

/** Counts the times Settings was asked to open at the shortcuts; the list answers each once. */
const useShortcutsAsked = create<{ asked: number }>(() => ({ asked: 0 }))
let answered = 0

/** VS Code's Keyboard Shortcuts (⌘K ⌘S): Settings, at this list, with its filter ready to type in. */
export function openKeyboardShortcuts(): void {
  useStone.getState().setSettingsOpen(true)
  useShortcutsAsked.setState((s) => ({ asked: s.asked + 1 }))
}

/**
 * Rebinding.
 *
 * Recording a chord means listening for the next keydown rather than parsing
 * typed text — nobody should have to know that the app spells the command key
 * `Mod`. The listener sits on the button itself, so the window handler never
 * sees the keystroke and a user can rebind ⌘K without the palette opening
 * underneath them.
 */
export function KeybindingSettings() {
  const settings = useStone((s) => s.settings)
  const updateSettings = useStone((s) => s.updateSettings)
  const [recording, setRecording] = useState<string | null>(null)
  /** The first key of a pair being recorded, until the second key or Enter. */
  const [first, setFirst] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const asked = useShortcutsAsked((s) => s.asked)
  const section = useRef<HTMLElement>(null)
  const filterField = useRef<HTMLInputElement>(null)

  const overrides = settings?.keybindings ?? {}
  const keymap = useMemo(() => buildKeymap(overrides), [overrides])

  useEffect(() => {
    if (asked === answered) return
    answered = asked
    // After Settings' own focus trap, which puts focus on its first field as it opens.
    requestAnimationFrame(() => {
      section.current?.scrollIntoView({ block: 'start' })
      filterField.current?.focus()
    })
  }, [asked])

  /**
   * A command's keys as listed: the user's, else its own and those the note's editor answers for it, which the user
   * can change here too (decision 638).
   */
  const shownKeys = useCallback(
    (command: CommandDef): string[] =>
      listedOnce(
        overrides[command.id] !== undefined
          ? keysFor(command, overrides)
          : keysFor({ ...command, defaultKeys: [...command.defaultKeys, ...ownKeysOf(command.id)] }, overrides)
      ),
    [overrides]
  )

  /** Chord → command ids, so a clash can be named rather than silently resolved. */
  const clashes = useMemo(() => {
    const seen = new Map<string, string[]>()
    for (const command of COMMANDS) {
      for (const chord of shownKeys(command)) {
        seen.set(chord, [...(seen.get(chord) ?? []), command.id])
      }
    }
    return seen
  }, [shownKeys])

  if (!settings) return null

  const setKeys = (id: string, keys: string[]): void => {
    void updateSettings({ keybindings: { ...overrides, [id]: keys } })
  }

  const reset = (id: string): void => {
    const next = { ...overrides }
    delete next[id]
    void updateSettings({ keybindings: next })
  }

  const stopRecording = (): void => {
    setRecording(null)
    setFirst(null)
  }

  // A pair is its two keys pressed in turn; Enter after the first keeps that one alone.
  const record = (id: string, event: React.KeyboardEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Escape') {
      stopRecording()
      return
    }
    const chord = chordFromEvent(event.nativeEvent)
    if (!chord) return
    if (first === null) {
      setFirst(chord)
      return
    }
    const command = COMMANDS.find((c) => c.id === id)
    if (!command) return
    setKeys(id, withBinding(shownKeys(command), chord === 'Enter' ? first : `${first} ${chord}`))
    stopRecording()
  }

  /** Under a command with a pair whose first key opens something of its own that would take the second key. */
  const unreachableText = (keys: string[]): string | null => {
    const lost = keys.find((binding) => !reachable(binding, keymap))
    if (lost === undefined) return null
    const [opener] = lost.split(' ')
    const opens = keymap.single.get(opener)
    const what = opens ? `“${commandLabel(opens, { query: '' })}”` : 'its own command'
    return `${formatChord(lost)} can’t be pressed: ${formatChord(opener)} runs ${what} first, so the second key needs ${formatChord('Mod')}.`
  }

  const labelOf = (id: string): string => {
    const command = COMMANDS.find((c) => c.id === id)
    return command ? commandLabel(command, { query: '' }) : id
  }

  /** The other commands answering to one of these keys, by name. */
  const sharing = (id: string, keys: string[]): string[] => [
    ...new Set(keys.flatMap((k) => clashes.get(k) ?? []).filter((other) => other !== id).map(labelOf))
  ]

  const visible = COMMANDS.filter(
    (c) =>
      bindingMatches(filter, commandLabel(c, { query: '' }), shownKeys(c)) || bindingMatches(filter, idWords(c.id), [])
  )

  return (
    <section ref={section}>
      <div className="eyebrow" style={{ marginBottom: 'var(--sp-3)' }}>
        Keyboard
      </div>

      <div className="row">
        <div className="row__label">
          <b>Shortcuts</b>
          <span>
            Click a chord to remove it, or add another. A command can answer to more than one. For two keys in turn,
            such as {formatChord('Mod+K Mod+S')}, press the second straight after the first; Enter keeps the first alone.
            Search by name or by keys, such as “cmd k”.
          </span>
        </div>
        <input
          ref={filterField}
          className="field"
          style={{ width: 180 }}
          placeholder="Filter commands…"
          aria-label="Filter commands by name or key"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>

      {GROUPS.map((group) => {
        const rows = visible.filter((c) => c.group === group)
        if (rows.length === 0) return null
        return (
          <div key={group} data-settings-group style={{ marginTop: 'var(--sp-4)' }}>
            <div className="eyebrow" style={{ opacity: 0.6, marginBottom: 'var(--sp-2)' }}>
              {group}
            </div>
            {rows.map((command) => {
              const keys = shownKeys(command)
              const custom = overrides[command.id] !== undefined
              const clash = clashText(sharing(command.id, keys))
              const unreachable = unreachableText(keys)
              return (
                <div className="row" key={command.id} style={{ marginTop: 'var(--sp-2)' }}>
                  <div className="row__label">
                    <b>{commandLabel(command, { query: '' })}</b>
                    {clash && <span style={{ color: 'var(--red)' }}>{clash}</span>}
                    {unreachable && <span style={{ color: 'var(--red)' }}>{unreachable}</span>}
                  </div>

                  <div className="chips" style={{ justifyContent: 'flex-end' }}>
                    {keys.map((chord) => (
                      <button
                        key={chord}
                        type="button"
                        className="tagchip"
                        data-tip="Remove this shortcut"
                        onClick={() => setKeys(command.id, keys.filter((k) => k !== chord))}
                      >
                        {formatChord(chord)}
                        <b>
                          <IconX size={10} />
                        </b>
                      </button>
                    ))}

                    {recording === command.id ? (
                      <button
                        type="button"
                        className="tagchip"
                        autoFocus
                        onKeyDown={(e) => record(command.id, e)}
                        onBlur={stopRecording}
                      >
                        {first === null ? 'Press a chord…' : `${formatChord(first)}, then a second key or Enter`}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn--ghost btn--icon btn--sm"
                        aria-label={`Add a shortcut for ${commandLabel(command, { query: '' })}`}
                        onClick={() => {
                          setFirst(null)
                          setRecording(command.id)
                        }}
                      >
                        <IconPlus size={12} />
                      </button>
                    )}

                    {custom && (
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => reset(command.id)}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )
      })}
    </section>
  )
}
