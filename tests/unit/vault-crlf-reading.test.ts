/**
 * A note written with Windows line endings is read as the same note written with plain ones (PROGRESS.md decision
 * 271). The file keeps its endings (decision 147), and the index read it as it was: a line ending in `\r` matched
 * no task and opened no code block, so the note's tasks were missing from every task view, and a heading, a task
 * or a link inside its code blocks counted as the note's own. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

const NOTE = [
  '---',
  'status: draft',
  '---',
  '',
  '# Plan',
  '',
  'Ship with Other soon.',
  '',
  '- [ ] Ship it @2024-05-01 #work',
  '- [x] Agree the date',
  '',
  '```js',
  '# not a heading',
  '- [ ] not a task',
  'see [[Other]] and [[Missing]]',
  '```',
  '',
  'Then [[Other]].',
  '',
  '## Risks',
  ''
].join('\n')

let root = ''
let vault: Vault | null = null

async function openWith(text: string): Promise<Vault> {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-crlf-reading-'))
  fs.writeFileSync(path.join(root, 'Plan.md'), text)
  fs.writeFileSync(path.join(root, 'Other.md'), '# Other\n')
  vault = new Vault()
  await vault.open(root)
  return vault
}

async function closeVault(): Promise<void> {
  await vault?.close()
  vault = null
  if (root) fs.rmSync(root, { recursive: true, force: true })
}

/** Everything the vault reads from a note's text, in a form two readings can be compared by. */
async function reading(opened: Vault): Promise<object> {
  const meta = opened.listNotes().find((note) => note.relPath === 'Plan.md')!
  return {
    title: meta.title,
    headings: meta.headings.map((heading) => heading.text),
    links: [...meta.links].sort(),
    tags: meta.tags,
    excerpt: meta.excerpt,
    tasks: opened.tasksFor('Plan.md').map((task) => [task.text, task.status, task.due, task.line]),
    problems: opened.problems([]).filter((found) => found.relPath === 'Plan.md'),
    mentions: (await opened.unlinkedMentions('Other.md')).map((mention) => [mention.relPath, mention.line, mention.text]),
    backlinkLines: (await opened.linkedMentions('Other.md')).map((mention) => [mention.relPath, mention.line, mention.text]),
    searched: (await opened.search('date')).map((hit) => hit.matches.map((match) => [match.line, match.text, match.from, match.to]))
  }
}

afterEach(closeVault)

describe('a note with Windows line endings (decision 271)', () => {
  it('has its tasks, and nothing from its code blocks, in the index', async () => {
    const opened = await openWith(NOTE.replace(/\n/g, '\r\n'))
    expect(opened.tasksFor('Plan.md').map((task) => task.text)).toEqual(['Ship it', 'Agree the date'])
    const meta = opened.listNotes().find((note) => note.relPath === 'Plan.md')!
    expect(meta.headings.map((heading) => heading.text)).toEqual(['Plan', 'Risks'])
    expect(meta.links).toEqual(['Other'])
    expect(meta.excerpt).not.toContain('not a heading')
    expect(opened.problems([]).filter((found) => found.relPath === 'Plan.md')).toEqual([])
  })

  it('is read everywhere as the same note with plain line endings', async () => {
    const plain = await reading(await openWith(NOTE))
    await closeVault()
    expect(await reading(await openWith(NOTE.replace(/\n/g, '\r\n')))).toEqual(plain)
  })
})
