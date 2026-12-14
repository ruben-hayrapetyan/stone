import { useState } from 'react'
import type { PropertyDef, PropertyType } from '@shared/types'
import { checkboxTicked, propertyScalar, readFrontmatterKey, readFrontmatterList } from '@shared/frontmatter'
import { dateField } from '@shared/date-field'
import { SuggestInput } from './SuggestInput'

interface Props {
  id: string
  name: string
  type: PropertyType
  def: PropertyDef | undefined
  content: string
  setScalar: (value: string) => void
  setList: (values: string[]) => void
}

function inputTypeFor(type: PropertyType): string {
  if (type === 'number') return 'number'
  if (type === 'url') return 'url'
  return 'text'
}

/**
 * A property's value in the Properties panel (decision 177). Each key is written to the note, but while the field
 * has the keyboard it shows what was typed rather than the value read back: read back, the value is trimmed and
 * unquoted, so a space or a comma typed at the end vanished. A cleared field leaves the property, empty.
 */
export function PropertyValue({ id, name, type, def, content, setScalar, setList }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const done = (): void => setDraft(null)

  if (type === 'checkbox') {
    return (
      <input
        id={id}
        type="checkbox"
        className="props__check"
        checked={checkboxTicked(content, name)}
        onChange={(e) => setScalar(e.target.checked ? 'true' : 'false')}
      />
    )
  }

  if (type === 'multi') {
    const stored = readFrontmatterList(content, name).join(', ')
    return (
      <input
        id={id}
        className="field props__value"
        value={draft ?? stored}
        placeholder="a, b, c"
        onChange={(e) => {
          setDraft(e.target.value)
          setList(e.target.value.split(','))
        }}
        onBlur={done}
      />
    )
  }

  const stored = readFrontmatterKey(content, name) ?? ''
  const write = (text: string): void => {
    setDraft(text)
    setScalar(propertyScalar(type, text))
  }

  if (type === 'select' && def && def.options.length > 0) {
    return (
      <SuggestInput id={id} className="field props__value" options={def.options} value={draft ?? stored} onValueChange={write} onBlur={done} />
    )
  }

  return (
    <input
      id={id}
      className="field props__value"
      {...(type === 'date' ? dateField(draft ?? stored) : { type: inputTypeFor(type), value: draft ?? stored })}
      onChange={(e) => write(e.target.value)}
      onBlur={done}
    />
  )
}
