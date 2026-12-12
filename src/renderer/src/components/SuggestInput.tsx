import { useId, useMemo, useState, type CSSProperties, type InputHTMLAttributes, type KeyboardEvent, type Ref } from 'react'
import { moveHighlight, pickSuggestions } from '../lib/suggest'
import { composing } from '../lib/composing'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list' | 'style'> & {
  value: string
  options: string[]
  onValueChange: (value: string) => void
  /** Reaches the field itself, for a dialog that focuses it. */
  ref?: Ref<HTMLInputElement>
  /** Applies to the field as a whole, so a width set here sizes the list too. */
  style?: CSSProperties
}

/**
 * A text field with suggestions drawn by the page. It replaces `<datalist>`,
 * whose native popup took the app down in this Electron on the first key.
 * Arrow keys move through the list, Enter takes the highlighted one, Escape
 * closes the list before it reaches the field's own Escape.
 */
export function SuggestInput({ value, options, onValueChange, onKeyDown, onFocus, onBlur, style, ...input }: Props) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState<number | null>(null)
  const shown = useMemo(() => (open ? pickSuggestions(value, options) : []), [open, value, options])
  const active = highlight !== null && highlight < shown.length ? highlight : null

  const close = (): void => {
    setOpen(false)
    setHighlight(null)
  }
  const pick = (option: string): void => {
    onValueChange(option)
    close()
  }

  const keyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (composing(event.nativeEvent)) return
    if (shown.length > 0) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        setHighlight((at) => moveHighlight(at, event.key === 'ArrowDown' ? 1 : -1, shown.length))
        return
      }
      if (event.key === 'Enter' && active !== null) {
        event.preventDefault()
        pick(shown[active])
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close()
        return
      }
    }
    onKeyDown?.(event)
  }

  return (
    <span className="suggest-field" style={style}>
      <input
        {...input}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown.length > 0}
        aria-controls={shown.length > 0 ? listId : undefined}
        aria-activedescendant={active === null ? undefined : `${listId}-${active}`}
        value={value}
        onChange={(event) => {
          onValueChange(event.target.value)
          setOpen(true)
          setHighlight(null)
        }}
        onFocus={(event) => {
          setOpen(true)
          onFocus?.(event)
        }}
        onBlur={(event) => {
          close()
          onBlur?.(event)
        }}
        onKeyDown={keyDown}
      />
      {shown.length > 0 && (
        <ul className="suggest" id={listId} role="listbox">
          {shown.map((option, index) => (
            <li
              key={option}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={`suggest__item ${index === active ? 'suggest__item--active' : ''}`}
              // Before the field's blur, which would close the list under the pointer.
              onMouseDown={(event) => {
                event.preventDefault()
                pick(option)
              }}
            >
              {option}
            </li>
          ))}
        </ul>
      )}
    </span>
  )
}
