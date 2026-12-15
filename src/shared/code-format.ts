import { CODE_LANGUAGES } from './code-langs'
import { ownEntry } from './own-entry'
import { closesFence, fenceOpening } from './fences'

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


/** Every closed code block in the lines, in order; a block left open is not one. */
export function codeBlocks(lines: string[]): CodeBlock[] {
  const blocks: CodeBlock[] = []
  let i = 0
  while (i < lines.length) {
    // A block in a quote is not one here: the language tools map its code's columns to the note's (decision 664).
    const open = fenceOpening(lines[i])
    if (!open || open.depth > 0) {
      i++
      continue
    }
    let end = i + 1
    while (end < lines.length && !closesFence(lines[end], open)) end++
    if (end >= lines.length) break
    blocks.push({ start: i, end, lang: open.info.split(/\s+/)[0], body: lines.slice(i + 1, end).join('\n') })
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
