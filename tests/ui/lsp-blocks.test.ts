/**
 * A language with no notebook session shows its language server each block as its own document, and a notebook
 * language its blocks as one program (PROGRESS.md decision 514). Two C blocks with a `main` each were one program to
 * clangd, which reported "redefinition of 'main'". Against the fake server in tests/fixtures, which logs what it is
 * shown and reports a problem on any line that says `undefined_name`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const lspLog = path.join(dir, 'lsp-log.jsonl')
const FAKE_LSP = path.resolve(__dirname, '../fixtures/fake-lsp.mjs')
const lspCommand = `"${process.execPath}" "${FAKE_LSP}" "${lspLog}"`

const FIRST_C = 'int main(void) { return 0; }'
const SECOND_C = 'int main(void) { undefined_name; }'
const NOTE = [
  'Two programs',
  '',
  '```c',
  FIRST_C,
  '```',
  '',
  '```python',
  'x = 1',
  '```',
  '',
  '```c',
  SECOND_C,
  '```',
  '',
  '```python',
  'print(undefined_name)',
  '```',
  ''
].join('\n')

beforeAll(() => {
  writeVault(vault, { 'Code/Two.md': NOTE })
  const servers = { languageServers: true, languageServerCommands: { c: lspCommand, python: lspCommand } }
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify(servers))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Shown {
  method?: string
  params?: { textDocument?: { uri: string; text?: string }; contentChanges?: { text: string }[] }
}

/** Each document's latest text, by the copy's name beside the note. */
function documents(): Record<string, string> {
  const lines = fs.existsSync(lspLog) ? fs.readFileSync(lspLog, 'utf8').trim().split('\n') : []
  const latest: Record<string, string> = {}
  for (const message of lines.map((line) => JSON.parse(line) as Shown)) {
    const uri = message.params?.textDocument?.uri
    if (!uri) continue
    const name = decodeURIComponent(uri).split('/').pop()!
    if (message.method === 'textDocument/didOpen') latest[name] = message.params!.textDocument!.text!
    if (message.method === 'textDocument/didChange') latest[name] = message.params!.contentChanges![0].text
  }
  return latest
}

const keptLines = (text: string | undefined): string[] => (text ?? '').split('\n').filter(Boolean)
const problems = (): number =>
  ok(dir, 'eval', `document.querySelectorAll('.panes__pane[data-active="true"] .cm-lsp-error').length`).value as number

describe('a note’s documents for its language servers (decision 514)', () => {
  it('are one for each C block, each holding its block alone, and one for all the Python', async () => {
    ok(dir, 'call', 'openNote', '"Code/Two.md"', '{"keep":true}')
    const names = ['Two.md.1.c', 'Two.md.2.c', 'Two.md.py']
    const shown = await until(documents, (docs) => names.every((name) => name in docs), 20_000)
    expect(Object.keys(shown).sort()).toEqual(['Two.md.1.c', 'Two.md.2.c', 'Two.md.py'])
    expect(keptLines(shown['Two.md.1.c'])).toEqual([FIRST_C])
    expect(keptLines(shown['Two.md.2.c'])).toEqual([SECOND_C])
    expect(keptLines(shown['Two.md.py'])).toEqual(['x = 1', 'print(undefined_name)'])
    expect(shown['Two.md.2.c'].split('\n')[11]).toBe(SECOND_C)
  })

  it('each have their problems shown, one block’s beside another’s', async () => {
    expect(await until(problems, (count) => count === 2, 15_000)).toBe(2)
  })

  it('empty a block’s document once the block is taken out, and its problem goes', async () => {
    expect(keptLines(documents()['Two.md.2.c'])).toEqual([SECOND_C])
    const without = NOTE.replace(['', '```c', SECOND_C, '```', ''].join('\n'), '\n')
    ok(dir, 'click', 'css=.panes__pane[data-active="true"] .cm-content')
    ok(dir, 'select', '0', '--text', without)
    await until(() => keptLines(documents()['Two.md.2.c']), (lines) => lines.length === 0, 15_000)
    expect(await until(problems, (count) => count === 1, 15_000)).toBe(1)
  })
})
