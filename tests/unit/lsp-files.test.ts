import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { docText, virtualText } from '@shared/lsp-docs'
import type { EditTarget, LspFileEdit, LspTextEdit } from '@shared/lsp-edits'
import { applyElsewhere, fileEditsOf } from '../../src/main/lsp-files'

let vault: string

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-lsp-files-'))
})

afterEach(() => {
  fs.rmSync(vault, { recursive: true, force: true })
})

const where = (target: EditTarget): string => path.join(vault, target.kind === 'note' ? target.notePath : target.kind === 'file' ? target.relPath : 'never')
const io = {
  read: async (target: EditTarget) => (fs.existsSync(where(target)) ? fs.readFileSync(where(target), 'utf8') : null),
  write: async (target: EditTarget, text: string) => fs.writeFileSync(where(target), text)
}
const at = (line: number, from: number, to: number, newText: string): LspTextEdit => ({
  range: { start: { line, character: from }, end: { line, character: to } },
  newText
})

describe('fileEditsOf', () => {
  it('says which note, vault file or outside file each document is, with what the server saw of it', () => {
    const uri = (p: string) => `file://${p}`
    const seen = new Map([[uri(`${vault}/A.md.py`), 'seen A']])
    const files = fileEditsOf(
      { changes: { [uri(`${vault}/A.md.py`)]: [at(0, 0, 0, 'x')], [uri(`${vault}/lib.py`)]: [at(0, 0, 0, 'y')], 'file:///elsewhere/x.py': [], 'untitled:1': [] } },
      vault,
      (u) => seen.get(u) ?? null
    )
    expect(files.files.map((f) => [f.target, f.seen])).toEqual([
      [{ kind: 'note', notePath: 'A.md' }, 'seen A'],
      [{ kind: 'file', relPath: 'lib.py' }, null],
      [{ kind: 'outside', path: '/elsewhere/x.py' }, null],
      [{ kind: 'outside', path: 'untitled:1' }, null]
    ])
  })
})

describe('applyElsewhere', () => {
  const note = 'Prose about total.\n```python\ntotal = 1\n```\n'

  it('changes another note inside its blocks only, when it still holds what the server saw', async () => {
    fs.writeFileSync(path.join(vault, 'B.md'), note)
    const files: LspFileEdit[] = [
      { target: { kind: 'note', notePath: 'B.md' }, edits: [at(2, 0, 5, 'amount'), at(0, 12, 17, 'amount')], seen: virtualText(note, 'python') }
    ]
    expect(await applyElsewhere(files, 'python', io)).toEqual({ places: 1, files: 1, outsideVault: 0, outsideBlocks: 1, stale: 0 })
    expect(fs.readFileSync(path.join(vault, 'B.md'), 'utf8')).toBe('Prose about total.\n```python\namount = 1\n```\n')
  })

  it('leaves a note alone that changed since the server saw it, or has gone', async () => {
    fs.writeFileSync(path.join(vault, 'B.md'), note)
    const files: LspFileEdit[] = [
      { target: { kind: 'note', notePath: 'B.md' }, edits: [at(2, 0, 5, 'amount')], seen: '\n\nsomething else\n\n' },
      { target: { kind: 'note', notePath: 'Gone.md' }, edits: [at(2, 0, 5, 'amount')], seen: null }
    ]
    expect(await applyElsewhere(files, 'python', io)).toEqual({ places: 0, files: 0, outsideVault: 0, outsideBlocks: 0, stale: 2 })
    expect(fs.readFileSync(path.join(vault, 'B.md'), 'utf8')).toBe(note)
  })

  it('changes one block of another note when that block still holds what the server saw (decision 514)', async () => {
    const two = '```c\nint total;\n```\n```c\nint total;\n```\n'
    fs.writeFileSync(path.join(vault, 'C.md'), two)
    const second = { kind: 'note' as const, notePath: 'C.md', part: 2 }
    const files: LspFileEdit[] = [{ target: second, edits: [at(4, 4, 9, 'amount')], seen: docText(two, 'c', 2) }]
    expect(await applyElsewhere(files, 'c', io)).toEqual({ places: 1, files: 1, outsideVault: 0, outsideBlocks: 0, stale: 0 })
    expect(fs.readFileSync(path.join(vault, 'C.md'), 'utf8')).toBe('```c\nint total;\n```\n```c\nint amount;\n```\n')
    const stale: LspFileEdit[] = [{ target: second, edits: [at(4, 4, 10, 'sum')], seen: docText(two, 'c', 1) }]
    expect((await applyElsewhere(stale, 'c', io)).stale).toBe(1)
  })

  it('changes a plain file in the vault wholly, and never one outside it', async () => {
    fs.writeFileSync(path.join(vault, 'lib.py'), 'total = 3\n')
    const files: LspFileEdit[] = [
      { target: { kind: 'file', relPath: 'lib.py' }, edits: [at(0, 0, 5, 'amount')], seen: null },
      { target: { kind: 'outside', path: '/usr/lib/x.py' }, edits: [at(0, 0, 5, 'amount')], seen: null }
    ]
    expect(await applyElsewhere(files, 'python', io)).toEqual({ places: 1, files: 1, outsideVault: 1, outsideBlocks: 0, stale: 0 })
    expect(fs.readFileSync(path.join(vault, 'lib.py'), 'utf8')).toBe('amount = 3\n')
  })

  it('leaves a plain file alone that changed since the server saw it', async () => {
    fs.writeFileSync(path.join(vault, 'lib.py'), 'total = 4\n')
    const files: LspFileEdit[] = [{ target: { kind: 'file', relPath: 'lib.py' }, edits: [at(0, 0, 5, 'amount')], seen: 'total = 3\n' }]
    expect((await applyElsewhere(files, 'python', io)).stale).toBe(1)
    expect(fs.readFileSync(path.join(vault, 'lib.py'), 'utf8')).toBe('total = 4\n')
  })

  it('writes nothing when every edit to a note falls outside its blocks', async () => {
    fs.writeFileSync(path.join(vault, 'B.md'), note)
    const before = fs.statSync(path.join(vault, 'B.md')).mtimeMs
    const files: LspFileEdit[] = [{ target: { kind: 'note', notePath: 'B.md' }, edits: [at(0, 0, 5, 'x')], seen: virtualText(note, 'python') }]
    expect(await applyElsewhere(files, 'python', io)).toEqual({ places: 0, files: 0, outsideVault: 0, outsideBlocks: 1, stale: 0 })
    expect(fs.statSync(path.join(vault, 'B.md')).mtimeMs).toBe(before)
  })
})
