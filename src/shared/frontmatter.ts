/**
 * Minimal, surgical frontmatter editing.
 *
 * Page icons and covers are stored as ordinary YAML keys so the note stays
 * portable. Rewriting the block with a YAML serialiser would reformat and
 * reorder everything the user wrote, so these helpers touch one line and leave
 * the rest of the file byte-for-byte intact.
 */

import type { PropertyType } from './types'

const BLOCK_RE = /^(---[ \t]*\r?\n)([\s\S]*?)(\r?\n---[ \t]*\r?\n?)/

/**
 * A key at the block's top level, at the margin, as `listFrontmatterKeys` lists them. Found at any indent, a nested
 * `  status:` or a line of a `|` block was taken for the property, and writing it broke the YAML (decision 312).
 */
function keyLineRe(key: string): RegExp {
  return new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:`)
}

/**
 * Values YAML would read as something other than the text that was typed: a
 * number (`icon: 7`), a boolean, or a line starting with an indicator such as
 * `#`, `>` or `*`. Page icons run straight into all three, and an unquoted one
 * comes back from the indexer as 7, as null, or as a parse error.
 */
const YAML_INDICATOR_RE = /^[-?:,[\]{}#&*!|>'"%@`]/
// A dot spells infinity and not-a-number, and a sign may stand before a hex or binary number (decision 344).
const YAML_NUMBER_RE = /^[+-]?(?:\d[\d_]*(?:\.[\d_]*)?|\.[\d_]+)(?:e[+-]?\d+)?$|^[+-]?0[xob]|^[+-]?\.(?:inf|nan)$/i
const YAML_KEYWORD_RE = /^(?:true|false|yes|no|on|off|null|~)$/i
/** A time: YAML reads digits in `:` pairs as one number in base 60, so `12:30` was indexed as 750 (decision 266). */
const YAML_BASE_60_RE = /^[+-]?\d[\d_]*(?::[0-5]?\d)+(?:\.[\d_]*)?$/

/** Quote a scalar when plain YAML would misread it; otherwise leave it bare. */
export function yamlScalar(value: string): string {
  const bare =
    value.length > 0 &&
    value === value.trim() &&
    !YAML_INDICATOR_RE.test(value) &&
    !YAML_NUMBER_RE.test(value) &&
    !YAML_KEYWORD_RE.test(value) &&
    !YAML_BASE_60_RE.test(value) &&
    !value.includes(': ') &&
    !value.endsWith(':') &&
    !/\s#/.test(value)
  return bare ? value : `'${value.replace(/'/g, "''")}'`
}

/** Undo `yamlScalar`, and the plain quoting a hand-edited note might use. */
function unquote(value: string): string {
  const quote = value[0]
  if ((quote === "'" || quote === '"') && value.length > 1 && value.endsWith(quote)) {
    const inner = value.slice(1, -1)
    return quote === "'" ? inner.replace(/''/g, "'") : inner
  }
  return value
}

/**
 * Whether a checkbox key is ticked: true written as the index reads it, `True` and `TRUE` as well as `true`, where the
 * Properties panel left a box empty for `done: True` that views showed as Yes (decision 584).
 */
export function checkboxTicked(raw: string, key: string): boolean {
  return /^(?:true|True|TRUE)$/.test(readFrontmatterKey(raw, key) ?? '')
}

/** Read a single scalar key, or null when absent. */
export function readFrontmatterKey(raw: string, key: string): string | null {
  const m = BLOCK_RE.exec(raw)
  if (!m) return null
  for (const line of m[2].split(/\r?\n/)) {
    if (keyLineRe(key).test(line)) {
      return unquote(line.slice(line.indexOf(':') + 1).trim()) || null
    }
  }
  return null
}

/**
 * Set or remove a scalar key. Creates the frontmatter block when the note has
 * none, and removes the block entirely when the last key is cleared. A key's
 * value takes in the lines under it, the items of a list written one to a
 * line: left behind, they would belong to the key above (decision 177). An
 * empty value is written as the key alone.
 */
export function setFrontmatterKey(raw: string, key: string, value: string | null): string {
  const m = BLOCK_RE.exec(raw)
  const line = `${key}:${value ? ` ${value}` : ''}`

  if (!m) {
    if (value === null) return raw
    return `---\n${line}\n---\n\n${raw}`
  }

  const [full, open, block, close] = m
  const rest = raw.slice(full.length)
  const lines = block.split(/\r?\n/)
  const index = lines.findIndex((text) => keyLineRe(key).test(text))

  if (index === -1) {
    if (value === null) return raw
    lines.push(line)
  } else {
    lines.splice(index, valueSpan(lines, index), ...(value === null ? [] : [line]))
  }

  const next = lines.join('\n')
  // An empty block would leave a bare `---` pair, which markdown reads as a rule.
  if (!next.trim()) return rest.replace(/^\r?\n/, '')
  return `${open}${next}${close}${rest}`
}

/** How many lines the key on line `index` holds: its own and the indented or `- ` lines under it. */
function valueSpan(lines: string[], index: number): number {
  let end = index + 1
  while (end < lines.length && /^(\s+\S|\s*-(\s|$))/.test(lines[end])) end++
  return end - index
}

/**
 * Read a key that may hold a list, in either YAML shape:
 *
 *   tags: [a, b]        tags:
 *                         - a
 *                         - b
 */
export function readFrontmatterList(raw: string, key: string): string[] {
  const m = BLOCK_RE.exec(raw)
  if (!m) return []
  const lines = m[2].split(/\r?\n/)
  const index = lines.findIndex((line) => keyLineRe(key).test(line))
  if (index === -1) return []

  const inline = lines[index].slice(lines[index].indexOf(':') + 1).trim()
  if (inline) {
    return inline
      .replace(/^\[|\]$/g, '')
      .split(',')
      .map((s) => unquote(s.trim()))
      .filter(Boolean)
  }

  const out: string[] = []
  for (let i = index + 1; i < lines.length; i++) {
    const item = /^\s*-\s+(.*)$/.exec(lines[i])
    if (!item) break
    out.push(unquote(item[1].trim()))
  }
  return out
}

/**
 * Write a list key in the inline `[a, b]` form on its own line, in place. An
 * emptied list stays as `[]`: removing the key is the panel's x, not clearing
 * the field (decision 177).
 */
export function setFrontmatterList(raw: string, key: string, values: string[]): string {
  return setFrontmatterKey(raw, key, flowList(values))
}

/**
 * A list for frontmatter, `[a, b]`, that reads back as it was given; an empty item is left out. An import and a
 * clip wrote their tags bare, so a tag `#urgent` made the rest of the line a comment and broke the frontmatter
 * (decision 344).
 */
export function flowList(values: string[]): string {
  return `[${values.map((v) => v.trim()).filter(Boolean).map(flowScalar).join(', ')}]`
}

/** The items of a list typed as text, between its commas. */
export function listItems(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

/**
 * A note's text with a property set from what was typed for it, as a view sets one: a list from the text
 * between its commas, anything else as `propertyScalar` writes it, and no value removes the key. A list
 * written as one string of its items stopped being a list (decision 192).
 */
export function setProperty(raw: string, key: string, value: string | null, type: PropertyType): string {
  if (value === null) return setFrontmatterKey(raw, key, null)
  if (type === 'multi') return setFrontmatterList(raw, key, listItems(value))
  return setFrontmatterKey(raw, key, propertyScalar(type, value))
}

/**
 * A date, as YAML reads it. A date property is written bare on purpose, but an item of a list is text: the tag
 * `2026-01-05` came back as a date, named "Mon Jan 05 2026 ..." (decision 344).
 */
const YAML_DATE_RE = /^\d{4}-\d\d?-\d\d?(?:$|[Tt\s])/

/** A list item as `yamlScalar` writes it, quoted too when it holds what ends or opens a list, or reads as a date. */
function flowScalar(value: string): string {
  return /[[\]{}]/.test(value) || YAML_DATE_RE.test(value) ? `'${value.replace(/'/g, "''")}'` : yamlScalar(value)
}

/**
 * A key at the margin, named as YAML reads a plain key: anything up to a colon and a space, so `due date`, `Café` and
 * `v1.2` too. Only A to Z, digits, `_` and `-` were listed, and a property Obsidian lets anyone name `due date`
 * never showed in the panel (decision 313). A list item, a comment or a quoted key is not one.
 */
const TOP_KEY_RE = /^([^\s#'"\-[\]{}?:,&*!|>%@`][^:]*?)[ \t]*:(?:\s|$)/

/** Every key present in the block, in file order. */
export function listFrontmatterKeys(raw: string): string[] {
  const m = BLOCK_RE.exec(raw)
  if (!m) return []
  const keys: string[] = []
  for (const line of m[2].split(/\r?\n/)) {
    const k = TOP_KEY_RE.exec(line)
    if (k) keys.push(k[1])
  }
  return keys
}

/** True when the raw text of a frontmatter value looks like a YAML list. */
export function isListValue(raw: string, key: string): boolean {
  const m = BLOCK_RE.exec(raw)
  if (!m) return false
  const lines = m[2].split(/\r?\n/)
  const index = lines.findIndex((line) => keyLineRe(key).test(line))
  if (index === -1) return false
  const inline = lines[index].slice(lines[index].indexOf(':') + 1).trim()
  if (inline.startsWith('[')) return true
  return index + 1 < lines.length && /^\s*-\s+/.test(lines[index + 1])
}

/** A number YAML reads as the very number written: no leading zero, which it reads as octal, and no underscores. */
const PLAIN_NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i

/**
 * What the properties panel writes for a typed value (decision 177): trimmed, and quoted where YAML would read
 * it as something else, as `Note: see x` or `#1`. A number is left bare to be read as one, but only when YAML reads it
 * as the number typed: `02135` came back as 1117 (third audit, canvas-views 4).
 */
export function propertyScalar(type: PropertyType, text: string): string {
  const value = text.trim()
  if (!value || type === 'checkbox' || (type === 'number' && PLAIN_NUMBER_RE.test(value))) return value
  return yamlScalar(value)
}
