/**
 * How far a code block indents: by the width its lines already use, or by its
 * language's usual one when nothing is indented yet. The editor used two
 * spaces everywhere, so Enter inside a four-space Python block indented by two
 * and the block stopped running with an IndentationError.
 */
const TWO_SPACE_LANGUAGES = new Set([
  'js', 'javascript', 'jsx', 'ts', 'typescript', 'tsx', 'json', 'yaml', 'yml',
  'html', 'xml', 'css', 'scss', 'ruby', 'rb', 'lua'
])

const NARROWEST = 2
const WIDEST = 8

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

export function indentUnitFor(lines: string[], language: string): string {
  let tabbed = 0
  const spaces: number[] = []
  for (const line of lines) {
    if (line.trim() === '') continue
    if (line.startsWith('\t')) tabbed++
    else {
      const width = line.length - line.trimStart().length
      if (width > 0) spaces.push(width)
    }
  }
  if (tabbed > spaces.length) return '\t'

  const step = spaces.reduce(gcd, 0)
  // A ragged one-space indent or a very wide one says nothing about the step the author meant.
  if (step >= NARROWEST && step <= WIDEST) return ' '.repeat(step)
  return TWO_SPACE_LANGUAGES.has(language.toLowerCase()) ? '  ' : '    '
}
