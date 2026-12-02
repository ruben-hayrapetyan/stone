import { useState, type ChangeEvent, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react'

/**
 * Text fields for Settings. Each change is saved at once, but the store hears
 * back only after main has written the file, so a field that showed the stored
 * text dropped every key pressed in between, and the spaces in a command its
 * setter trims. While it has focus a field shows what was typed; once it loses
 * focus it shows what was stored.
 */

interface Saves {
  value: string
  onSave: (text: string) => void
}

function useDraft({ value, onSave }: Saves) {
  const [draft, setDraft] = useState<string | null>(null)
  return {
    value: draft ?? value,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setDraft(event.target.value)
      onSave(event.target.value)
    },
    onBlur: () => setDraft(null)
  }
}

type Omitted = 'value' | 'onChange' | 'onBlur'

export function SettingField({ value, onSave, ...rest }: Saves & Omit<InputHTMLAttributes<HTMLInputElement>, Omitted>) {
  return <input {...rest} {...useDraft({ value, onSave })} />
}

export function SettingText({ value, onSave, ...rest }: Saves & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, Omitted>) {
  return <textarea {...rest} {...useDraft({ value, onSave })} />
}
