import { CODE_LANGUAGES } from './code-langs'
import { ownEntry } from './own-entry'

/** A fenced code block in a note: the fence lines and the code between them. */
export interface CodeBlock {
  start: number
  end: number
  lang: string
  body: string
}

/**
 * The command that formats a block's code, as VS Code's per-language default
 * formatter. A command set under any of the language's names counts, so
 * `python` serves a block fenced `py`.
 */
export function formatterFor(lang: string, formatters: Record<string, string>): string | null {
  const name = lang.trim().split(/\s+/)[0].toLowerCase()
  if (!name) return null
  const language = CODE_LANGUAGES.find((l) => l.aliases.includes(name))
  const names = language ? [language.id, ...language.aliases] : [name]
  for (const key of names) {
    const command = ownEntry(formatters, key)?.trim()
    if (command) return command
  }
  return null
}

const OPENER = /^\s*(`{3,}|~{3,})\s*(.*)$/

/** Every closed code block in the lines, in order; a block left open is not one. */
export function codeBlocks(lines: string[]): CodeBlock[] {
  const blocks: CodeBlock[] = []
  let i = 0
  while (i < lines.length) {
    const open = OPENER.exec(lines[i])
    if (!open) {
      i++
      continue
    }
    const fence = open[1]
    const closer = new RegExp(`^\\s*${fence[0] === '`' ? '`' : '~'}{${fence.length},}\\s*$`)
    let end = i + 1
    while (end < lines.length && !closer.test(lines[end])) end++
    if (end >= lines.length) break
    blocks.push({ start: i, end, lang: open[2].split(/\s+/)[0], body: lines.slice(i + 1, end).join('\n') })
    i = end + 1
  }
  return blocks
}

/** The closed code block that holds `line`, counting its fences, or null. */
export function blockAt(lines: string[], line: number): CodeBlock | null {
  return codeBlocks(lines).find((block) => line >= block.start && line <= block.end) ?? null
}

/** The note's text with the block's code replaced; formatters end with a line break the fence does not need. */
export function withBody(lines: string[], block: CodeBlock, code: string): string {
  return [...lines.slice(0, block.start + 1), code.replace(/\n$/, ''), ...lines.slice(block.end)].join('\n')
}
