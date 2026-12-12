/**
 * A value set from a view is written as YAML that reads back as that value
 * (PROGRESS.md decision 191). The Properties panel quoted what needed it, but
 * a table cell and a card dragged to a board's column wrote the text as it
 * was, so `Talk: part 2 #3` broke the note's frontmatter, and a column named
 * `Done: yes` did the same to every card dropped in it. A list edited in a
 * cell was written back as one string of its items (decision 192).
 */
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Talks/Talk.md': '---\nsource: plain\n---\n\nBody.\n',
    'Tasks/Done.md': "---\nstatus: 'Done: yes'\n---\n\nFinished.\n",
    'Tasks/Todo.md': '---\nstatus: todo\n---\n\nOpen.\n',
    'Topics/Topic.md': '---\ntopics:\n  - alpha\n  - beta\n---\n\nBody.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The note's frontmatter as YAML reads it, or null when it no longer parses. */
const frontmatterOf = (relPath: string): Record<string, unknown> | null => {
  try {
    return matter(fs.readFileSync(path.join(vault, relPath), 'utf8'), { cache: false } as never).data
  } catch {
    return null
  }
}

const view = (fields: Record<string, unknown>): string =>
  JSON.stringify({ icon: '', source: 'notes', filters: [], sorts: [], groupBy: null, columns: [], ...fields })

describe('a value set from a view (decision 191)', () => {
  it('is quoted when a table cell holds YAML’s own marks', async () => {
    ok(dir, 'call', 'saveView', view({ id: 'sources', name: 'Sources', kind: 'table', folder: 'Talks', columns: ['source'] }))
    ok(dir, 'run', 'view-views')
    await until(() => ok(dir, 'eval', "document.querySelectorAll('td.dbtable__cell--editable').length").value as number, (n) => n === 1)
    ok(dir, 'click', 'css=td.dbtable__cell--editable')
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', 'Talk: part 2 #3')
    ok(dir, 'press', 'Enter')
    await until(() => fs.readFileSync(path.join(vault, 'Talks/Talk.md'), 'utf8'), (text) => !text.includes('source: plain'), 10_000)
    expect(frontmatterOf('Talks/Talk.md')).toEqual({ source: 'Talk: part 2 #3' })
  })

  it('keeps a list a list when its cell is edited (decision 192)', async () => {
    ok(dir, 'call', 'saveView', view({ id: 'topics', name: 'Topics', kind: 'table', folder: 'Topics', columns: ['topics'] }))
    await until(() => ok(dir, 'eval', "document.querySelector('td.dbtable__cell--editable')?.textContent ?? ''").value as string, (text) => text.includes('alpha'))
    ok(dir, 'click', 'css=td.dbtable__cell--editable')
    expect(ok(dir, 'eval', "document.querySelector('.field--cell').value").value).toBe('alpha, beta')
    ok(dir, 'press', 'End')
    ok(dir, 'type', ', gamma')
    ok(dir, 'press', 'Enter')
    await until(() => fs.readFileSync(path.join(vault, 'Topics/Topic.md'), 'utf8'), (text) => text.includes('gamma'), 10_000)
    expect(frontmatterOf('Topics/Topic.md')).toEqual({ topics: ['alpha', 'beta', 'gamma'] })
  })

  it('is quoted when a card is dropped in a column whose name needs it', async () => {
    ok(dir, 'call', 'saveView', view({ id: 'status', name: 'Status', kind: 'board', folder: 'Tasks', groupBy: 'status' }))
    await until(() => ok(dir, 'eval', "document.querySelectorAll('.board__card').length").value as number, (n) => n === 2)
    ok(dir, 'drag', 'css=.board >> text=Todo', 'css=.board >> text=Done: yes')
    await until(() => fs.readFileSync(path.join(vault, 'Tasks/Todo.md'), 'utf8'), (text) => !text.includes('status: todo'), 10_000)
    expect(frontmatterOf('Tasks/Todo.md')).toEqual({ status: 'Done: yes' })
  })
})
