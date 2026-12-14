/**
 * The field a date property is edited in. A day with a time, `2026-12-20T14:00`, is no value of a day field, which
 * showed it empty and wrote a day picked there without the time (third audit, canvas-views 15); it gets a field for
 * both, as Obsidian's "Date & time" type. What neither field can hold, a zone or a range, is shown as written, in a
 * text field, so nothing of it is lost by opening it.
 */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_TIME_RE = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)$/

export interface DateField {
  type: 'date' | 'datetime-local' | 'text'
  value: string
}

export function dateField(written: string): DateField {
  const text = written.trim()
  const dayTime = DAY_TIME_RE.exec(text)
  if (dayTime) return { type: 'datetime-local', value: `${dayTime[1]}T${dayTime[2]}` }
  if (text === '' || DAY_RE.test(text)) return { type: 'date', value: text }
  return { type: 'text', value: written }
}
