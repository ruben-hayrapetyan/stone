/**
 * Reading a settings.json that a person may have edited by hand.
 *
 * One stray comma used to make the whole file unreadable, so the app came up
 * with defaults, and the next change wrote those defaults over everything the
 * person had set. This keeps every setting it can read, reads around comments
 * and stray commas, and says when a file is beyond it, so the caller can refuse
 * to overwrite that file.
 */

import { withoutByteOrderMark } from '@shared/line-endings'

export interface SettingsProblem {
  message: string
  line: number | null
  column: number | null
  /** Settings whose values had the wrong type and were replaced by defaults. */
  dropped: string[]
  /** False when the file could not be read at all: saving would erase it. */
  writable: boolean
}

/**
 * Whether a comma parts nothing: what stands beside it is a bracket, another comma, or the start or end of the file.
 * A comma after the file's last brace was kept, and every setting went back to its default (decision 347).
 */
const partsNothing = (beside: string, brackets: string): boolean => beside === '' || brackets.includes(beside)

/** Remove comments and stray commas outside strings: the hand-editing mistakes JSON refuses. */
export function repairJson(text: string): string {
  let out = ''
  let i = 0
  const lastSignificant = (): string => out.trimEnd().slice(-1)
  const nextSignificant = (from: number): string => text.slice(from).trimStart().slice(0, 1)
  while (i < text.length) {
    const char = text[i]
    if (char === '"') {
      let end = i + 1
      while (end < text.length && text[end] !== '"') end += text[end] === '\\' ? 2 : 1
      out += text.slice(i, end + 1)
      i = end + 1
    } else if (text.startsWith('//', i)) {
      const end = text.indexOf('\n', i)
      i = end < 0 ? text.length : end
    } else if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2)
      i = end < 0 ? text.length : end + 2
    } else if (
      char === ',' &&
      (partsNothing(nextSignificant(i + 1), ',}]') || partsNothing(lastSignificant(), '[{,'))
    ) {
      i++
    } else {
      out += char
      i++
    }
  }
  return out
}

/** Where JSON.parse gave up, as a 1-based line and column of the original text. */
export function errorPosition(text: string, error: unknown): { line: number; column: number } | null {
  const message = error instanceof Error ? error.message : ''
  const named = /line (\d+) column (\d+)/.exec(message)
  if (named) return { line: Number(named[1]), column: Number(named[2]) }
  const at = /position (\d+)/.exec(message)
  if (!at) return null
  const before = text.slice(0, Number(at[1])).split('\n')
  return { line: before.length, column: before[before.length - 1].length + 1 }
}

function kindOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function isObject(value: unknown): value is Record<string, unknown> {
  return kindOf(value) === 'object'
}

function parse(text: string): { value: unknown } | { error: unknown } {
  try {
    return { value: JSON.parse(text) }
  } catch (error) {
    return { error }
  }
}

export function readSettingsText<T extends object>(file: string, defaults: T): { settings: T; problem: SettingsProblem | null } {
  const raw = withoutByteOrderMark(file)
  if (raw.trim() === '') return { settings: { ...defaults }, problem: null }

  const strict = parse(raw)
  const position = 'error' in strict ? errorPosition(raw, strict.error) : null
  const read = 'value' in strict ? strict : parse(repairJson(raw))
  const where = position ? ` at line ${position.line}, column ${position.column}` : ''

  if (!('value' in read) || !isObject(read.value)) {
    const reason = 'value' in read ? 'does not hold a set of settings' : `has an error${where}`
    return {
      settings: { ...defaults },
      problem: {
        message: `settings.json ${reason}. Stone is using its defaults and won't change the file until it is fixed.`,
        line: position?.line ?? null,
        column: position?.column ?? null,
        dropped: [],
        writable: false
      }
    }
  }

  const settings: Record<string, unknown> = { ...(defaults as Record<string, unknown>) }
  const dropped: string[] = []
  for (const [key, value] of Object.entries(read.value)) {
    const expected = Object.hasOwn(defaults, key) ? kindOf((defaults as Record<string, unknown>)[key]) : null
    if (expected === null || expected === 'null' || kindOf(value) === expected) settings[key] = value
    else dropped.push(key)
  }

  const notes: string[] = []
  if (position) notes.push(`settings.json has an error${where}; Stone read every setting around it`)
  if (dropped.length > 0) notes.push(`these settings had the wrong kind of value and are back to their defaults: ${dropped.join(', ')}`)
  const problem: SettingsProblem | null =
    notes.length === 0 ? null : { message: `${notes.join('. ')}.`, line: position?.line ?? null, column: position?.column ?? null, dropped, writable: true }
  return { settings: settings as T, problem }
}
