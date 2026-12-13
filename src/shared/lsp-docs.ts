import { CODE_LANGUAGES } from './code-langs'
import { blockAt, codeBlocks, type CodeBlock } from './code-format'
import { kernelFor } from './code-kernels'
import { ownEntry } from './own-entry'

/**
 * What a language server sees of a note, and what Stone makes of its replies.
 *
 * A server is shown the note itself with every line outside the language's
 * blocks blanked, so a line and a column mean the same in the note and in
 * the server's document and nothing has to be translated either way. Every
 * block of the language is shown, as one program: a notebook's blocks are one,
 * and showing only the block under the caret would rewrite the server's
 * document, and its problems, every time the caret moved between blocks.
 */

/** A problem a server reported, at the note's own lines and columns. */
export interface LspDiagnostic {
  line: number
  from: number
  toLine: number
  to: number
  severity: 'error' | 'warning' | 'info'
  message: string
}

/** A completion offered by a server, as the editor lists it. */
export interface LspCompletion {
  label: string
  type: string
  detail: string | undefined
  insert: string
}

/** The servers VS Code's extensions start for each language, when the user has not named another. */
const USUAL_SERVERS: Record<string, string> = {
  python: 'pyright-langserver --stdio',
  javascript: 'typescript-language-server --stdio',
  typescript: 'typescript-language-server --stdio',
  rust: 'rust-analyzer',
  c: 'clangd',
  cpp: 'clangd',
  go: 'gopls',
  java: 'jdtls'
}

export function languageIdOf(lang: string): string | null {
  const name = lang.trim().toLowerCase()
  return CODE_LANGUAGES.find((language) => language.aliases.includes(name))?.id ?? null
}

export function virtualText(note: string, languageId: string): string {
  const lines = note.split('\n')
  const out = lines.map(() => '')
  for (const block of codeBlocks(lines)) {
    if (languageIdOf(block.lang) !== languageId) continue
    for (let i = block.start + 1; i < block.end; i++) out[i] = lines[i]
  }
  return out.join('\n')
}

/** One document a server is shown of a note, its lines where the note has them and every other line blank. */
export interface ServerDoc {
  langId: string
  /** Which block of its language it holds, from 1, for a language with no notebook; null for all of a notebook's. */
  part: number | null
  text: string
}

/** The note with only these blocks' lines kept, each in its place. */
function keptBlocks(lines: string[], blocks: CodeBlock[]): string {
  const out = lines.map(() => '')
  for (const block of blocks) for (let i = block.start + 1; i < block.end; i++) out[i] = lines[i]
  return out.join('\n')
}

/** Each known block, with its language and which of that language's blocks it is, from 1. */
function numberedBlocks(lines: string[]): { block: CodeBlock; langId: string; part: number }[] {
  const counts = new Map<string, number>()
  return codeBlocks(lines).flatMap((block) => {
    const langId = languageIdOf(block.lang)
    if (!langId) return []
    const part = (counts.get(langId) ?? 0) + 1
    counts.set(langId, part)
    return [{ block, langId, part }]
  })
}

/**
 * The documents a note shows its servers, in the order their first lines come. A notebook language's blocks are one
 * program (decision 90); any other language's blocks each run on their own, so each is its own document: two C blocks
 * with a `main` each were one program to clangd, which reported "redefinition of 'main'" (decision 514).
 */
export function serverDocs(note: string): ServerDoc[] {
  const lines = note.split('\n')
  const docs: ServerDoc[] = []
  for (const { block, langId, part } of numberedBlocks(lines)) {
    if (!kernelFor(langId)) docs.push({ langId, part, text: keptBlocks(lines, [block]) })
    else if (docs.every((doc) => doc.langId !== langId)) {
      docs.push({ langId, part: null, text: virtualText(note, langId) })
    }
  }
  return docs
}

/** The document holding a line of the note, fences included, or null outside a block of a language Stone knows. */
export function serverDocAt(note: string, line: number): ServerDoc | null {
  const lines = note.split('\n')
  const found = numberedBlocks(lines).find(({ block }) => line >= block.start && line <= block.end)
  if (!found) return null
  const part = kernelFor(found.langId) ? null : found.part
  return { langId: found.langId, part, text: docText(note, found.langId, part) }
}

/** A document's text from the note as it is now: one block's for a part, every block of the language's for none. */
export function docText(note: string, langId: string, part: number | null): string {
  if (part === null) return virtualText(note, langId)
  const lines = note.split('\n')
  const own = numberedBlocks(lines).filter((each) => each.langId === langId && each.part === part)
  return keptBlocks(lines, own.map(({ block }) => block))
}

/** The language of the code block at a line, when it is one Stone knows. */
export function serverLanguageAt(lines: string[], line: number): string | null {
  const block = blockAt(lines, line)
  return block ? languageIdOf(block.lang) : null
}

export function serverCommand(languageId: string, commands: Record<string, string>): string | null {
  return ownEntry(commands, languageId)?.trim() || ownEntry(USUAL_SERVERS, languageId) || null
}

/** LSP's CompletionItemKind, as the editor's completion types. */
const KINDS: Record<number, string> = {
  2: 'method',
  3: 'function',
  4: 'function',
  5: 'property',
  6: 'variable',
  7: 'class',
  8: 'interface',
  9: 'namespace',
  10: 'property',
  12: 'constant',
  13: 'enum',
  14: 'keyword',
  21: 'constant',
  22: 'type',
  25: 'type'
}

export function completionType(kind: number | undefined): string {
  return (kind !== undefined && KINDS[kind]) || 'text'
}

type Marked = string | { language?: string; kind?: string; value: string }

export function hoverText(hover: { contents: Marked | Marked[] } | null): string | null {
  if (!hover) return null
  const parts = Array.isArray(hover.contents) ? hover.contents : [hover.contents]
  const text = parts.map((part) => (typeof part === 'string' ? part : part.value)).join('\n\n')
  return text || null
}

export function diagnosticSeverity(severity: number | undefined): 'error' | 'warning' | 'info' {
  if (severity === 2) return 'warning'
  if (severity === 3 || severity === 4) return 'info'
  return 'error'
}

interface Signature {
  label: string
  parameters?: { label: string | [number, number] }[]
  activeParameter?: number
}

/** A signature cut around the parameter being typed, for showing it in bold. */
export function signatureParts(
  help: { signatures: Signature[]; activeSignature?: number; activeParameter?: number } | null
): { before: string; active: string; after: string } | null {
  if (!help || help.signatures.length === 0) return null
  const signature = help.signatures[help.activeSignature ?? 0] ?? help.signatures[0]
  const param = signature.parameters?.[signature.activeParameter ?? help.activeParameter ?? 0]
  const whole = { before: signature.label, active: '', after: '' }
  if (!param) return whole
  const [from, to] = typeof param.label === 'string'
    ? [signature.label.indexOf(param.label), signature.label.indexOf(param.label) + param.label.length]
    : param.label
  if (from < 0) return whole
  return { before: signature.label.slice(0, from), active: signature.label.slice(from, to), after: signature.label.slice(to) }
}
