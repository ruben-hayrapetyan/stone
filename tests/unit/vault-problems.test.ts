import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

function write(files: Record<string, string>): void {
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
}

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-problems-'))
  write({
    'Plan.md': '# Goals\nShip it ^ship\n',
    'Uses.md': 'See [[Plan#Goals]], [[Plan^ship]], [[Plan#Gone]] and [[Someday]].\n- [ ] pay @2026-02-30\n',
    'Clean.md': 'Nothing wrong with [[Plan]].\n',
    'Bad front.md': '---\ntitle: [oops\nstart: 17:00\n---\nbody\n',
    'Query.md': '```query\nview: Weekly\n```\n'
  })
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

const brief = (views: string[] = []): Record<string, string[]> =>
  Object.fromEntries(vault.problems(views).map((n) => [n.relPath, n.problems.map((p) => `${p.line} ${p.severity} ${p.code}`)]))

describe('the vault’s problems', () => {
  it('lists each note that has any, with its problems in reading order', () => {
    expect(brief()).toEqual({
      'Bad front.md': ['2 error frontmatter', '2 warning unquoted-time'],
      'Query.md': ['1 error query'],
      'Uses.md': ['0 warning missing-heading', '0 info missing-note', '1 warning bad-date']
    })
  })

  it('keeps the line the parser stopped on, which for an unclosed list is past it', () => {
    expect(vault.getMeta('Bad front.md')?.frontmatterError).toEqual({ message: expect.stringContaining('flow collection'), line: 3 })
    expect(vault.getMeta('Plan.md')?.frontmatterError).toBeNull()
  })

  it('knows the saved views it is told about', () => {
    expect(brief(['weekly'])['Query.md']).toBeUndefined()
  })

  it('reads links against the notes as they are now', async () => {
    await vault.saveNote('Plan.md', '# Goals\n# Gone\nShip it ^ship\n')
    await vault.createNote('', 'Someday')
    expect(brief()['Uses.md']).toEqual(['1 warning bad-date'])
    await vault.saveNote('Uses.md', 'fine\n')
    expect(brief()['Uses.md']).toBeUndefined()
    await vault.deleteNote('Plan.md')
    expect(brief()['Clean.md']).toEqual(['0 info missing-note'])
  })
})

describe('parseNote and broken frontmatter', () => {
  const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }

  it('reports the same fault every time the same text is read, not only the first', () => {
    const raw = '---\ntags: [a\n---\nbody #b\n'
    const first = parseNote('x.md', '/v/x.md', raw, stat).meta
    const again = parseNote('x.md', '/v/x.md', raw, stat).meta
    expect(first.frontmatterError?.line).toBe(3)
    expect(again.frontmatterError).toEqual(first.frontmatterError)
    expect(again.tags).toEqual(first.tags)
  })

})
