import { useEffect, useMemo, useRef } from 'react'
import { create } from 'zustand'
import { chosenIndex, lookOf, themeChoices, type ThemeChoice, type ThemeLook } from '@shared/theme-picker'
import { useFocusTrap } from '../lib/focus-trap'
import { useOnePicker } from '../lib/one-picker'
import { endPreview, previewLook, savedLook } from '../theme-preview'
import { usePointerRows } from './use-pointer-rows'
import { composing } from '../lib/composing'

/**
 * Choose a theme by looking at it (PROGRESS.md decision 105), as VS Code's
 * picker: each theme is shown as the selection reaches it, Enter keeps it, and
 * Escape puts back the one there before.
 */

interface Picker {
  open: boolean
  choices: ThemeChoice[]
  before: ThemeLook
  query: string
  cursor: number
}

const usePicker = create<Picker>(() => ({ open: false, choices: [], before: { theme: 'system', activeTheme: null }, query: '', cursor: 0 }))

export async function openThemePicker(): Promise<void> {
  const vaultThemes = await window.stone.vault.themes().catch(() => [])
  const before = savedLook()
  const choices = themeChoices(vaultThemes)
  usePicker.setState({ open: true, choices, before, query: '', cursor: Math.max(0, chosenIndex(choices, before)) })
}

function close(keep: ThemeLook | null): void {
  usePicker.setState({ open: false })
  endPreview(keep)
}

export function ThemePicker() {
  const { open, choices, before, query, cursor } = usePicker()
  const dialog = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialog, open)
  useOnePicker(open, () => close(null))
  const setCursor = (index: number): void => usePicker.setState({ cursor: index })
  const followPointer = usePointerRows(open, setCursor)

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return needle ? choices.filter((choice) => choice.label.toLowerCase().includes(needle)) : choices
  }, [choices, query])
  const current = rows[Math.min(cursor, rows.length - 1)]

  useEffect(() => {
    if (open && current) previewLook(lookOf(current, before))
  }, [open, current, before])

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [cursor, rows])

  if (!open) return null

  const keep = (choice: ThemeChoice | undefined): void => close(choice ? lookOf(choice, before) : null)

  return (
    // No scrim: the window behind is the preview, and dimming it showed every theme darker than it is (decision 166).
    <div className="overlay overlay--top overlay--clear" onMouseDown={() => close(null)} role="presentation">
      <div
        className="palette theme-picker"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Choose a theme"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <input
          // Focused by the focus trap, once it has noted where the keys were to give them back (decision 632).
          data-autofocus
          className="palette__input"
          placeholder="Choose a theme; each is shown as you move to it"
          value={query}
          onChange={(event) => usePicker.setState({ query: event.target.value, cursor: 0 })}
          onKeyDown={(event) => {
            if (composing(event.nativeEvent)) return
            if (event.key === 'ArrowDown') setCursor(Math.min(cursor + 1, rows.length - 1))
            else if (event.key === 'ArrowUp') setCursor(Math.max(cursor - 1, 0))
            else if (event.key === 'Enter') keep(current)
            else if (event.key === 'Escape') close(null)
            else return
            event.preventDefault()
          }}
        />
        <div className="palette__list" ref={listRef} role="listbox" aria-label="Themes">
          {rows.length === 0 && <p className="palette__empty">No theme matches “{query.trim()}”.</p>}
          {rows.map((choice, index) => (
            <button
              key={choice.kind === 'vault' ? choice.relPath : choice.id}
              type="button"
              role="option"
              aria-selected={choice === current}
              className="palette__row"
              // The keys stay in the field, where the arrows, Enter and Escape work (decision 630).
              tabIndex={-1}
              data-active={choice === current}
              onMouseMove={followPointer(index)}
              onClick={() => keep(choice)}
            >
              <span className="palette__label truncate">{choice.label}</span>
              {choice.kind === 'vault' && <span className="palette__kbd">In this vault</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
