/**
 * The find bar's arithmetic (PROGRESS.md decision 101): which match is
 * selected, what the count says, and a replacement given the capitalisation
 * of the match it replaces, as VS Code's Preserve Case does.
 */

type Case = 'upper' | 'lower' | 'capital' | null

function caseOf(text: string): Case {
  if (text.toUpperCase() === text.toLowerCase()) return null
  if (text === text.toUpperCase()) return 'upper'
  if (text === text.toLowerCase()) return 'lower'
  const first = text[0]
  return first !== first.toLowerCase() ? 'capital' : null
}

function inCase(kind: Case, text: string): string {
  if (kind === 'upper') return text.toUpperCase()
  if (kind === 'lower') return text.toLowerCase()
  if (kind === 'capital') return text.charAt(0).toUpperCase() + text.slice(1)
  return text
}

/**
 * Capitals for capitals, small letters for small letters, a capital first
 * letter for a capitalised match; a hyphenated or underscored name part by
 * part, when the replacement has as many parts and each part of the match
 * has a case of its own.
 */
export function keepCase(match: string, replacement: string): string {
  for (const separator of ['-', '_']) {
    const parts = match.split(separator)
    const into = replacement.split(separator)
    if (parts.length > 1 && parts.length === into.length && parts.every((part) => caseOf(part) !== null)) {
      return into.map((part, index) => inCase(caseOf(parts[index]), part)).join(separator)
    }
  }
  return inCase(caseOf(match), replacement)
}

/** Which match the selection is, if it is exactly one. */
export function matchIndex(matches: { from: number; to: number }[], from: number, to: number): number | null {
  const index = matches.findIndex((match) => match.from === from && match.to === to)
  return index < 0 ? null : index
}

/** "2 of 5", "5 results", "No results"; `capped` when counting stopped before the end. */
export function countLabel(index: number | null, total: number, capped: boolean): string {
  const shown = `${total}${capped ? '+' : ''}`
  if (index !== null) return `${index + 1} of ${shown}`
  if (total === 0) return 'No results'
  return `${shown} ${total === 1 && !capped ? 'result' : 'results'}`
}

/** The group a `$` and one or two digits name, and the digit left over when two would name too many. */
function groupAt(digits: string, groups: number): { index: number; rest: string } | null {
  const both = Number(digits)
  if (digits.length === 2 && both >= 1 && both <= groups) return { index: both, rest: '' }
  const first = Number(digits[0])
  return first >= 1 && first <= groups ? { index: first, rest: digits.slice(1) } : null
}

/**
 * The text a regular-expression match is replaced with, as VS Code writes it: `$&`, `$1` and `$<name>` as
 * JavaScript reads them, `$$` as one `$`, and `\n`, `\t` and `\\` as a line break, a tab and a backslash. A `$`
 * that names no group is left as typed.
 */
export function expandReplacement(template: string, match: RegExpMatchArray): string {
  return template.replace(/\$(\$|&|\d\d?|<([^>]*)>)|\\([nt\\])/g, (whole, dollar?: string, name?: string, escaped?: string) => {
    if (escaped !== undefined) return escaped === 'n' ? '\n' : escaped === 't' ? '\t' : '\\'
    if (dollar === '$') return '$'
    if (dollar === '&') return match[0]
    if (name !== undefined) return match.groups && name in match.groups ? (match.groups[name] ?? '') : whole
    const at = groupAt(dollar!, match.length - 1)
    return at ? (match[at.index] ?? '') + at.rest : whole
  })
}
