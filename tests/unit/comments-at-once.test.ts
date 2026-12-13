/**
 * Changes to comments made at once are all kept (PROGRESS.md decision 469). Every change reads the vault's
 * `.stone/comments.json`, changes the list and writes it back through one temporary file, so two at once failed when
 * the first had moved that file into place, or the later one wrote over the earlier one's change. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addComment, carryComments, listComments, removeComment, updateComment } from '../../src/main/comments'

let root: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-comments-at-once-'))
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const bodies = async (relPath: string): Promise<string[]> => (await listComments(root, relPath)).map((c) => c.body)

describe('comments changed at once (decision 469)', () => {
  it('keeps every comment added at once', async () => {
    const added = ['One', 'Two', 'Three', 'Four'].map((body) => addComment(root, 'Plan.md', 'Ship it.', body))
    expect((await Promise.allSettled(added)).filter((result) => result.status === 'rejected')).toEqual([])
    expect((await bodies('Plan.md')).sort()).toEqual(['Four', 'One', 'Three', 'Two'])
  })

  it('keeps two comments resolved at once resolved, and one removed at the same time removed', async () => {
    const first = await addComment(root, 'Plan.md', 'Ship it.', 'When?')
    const second = await addComment(root, 'Plan.md', 'Ship it.', 'Who?')
    const third = await addComment(root, 'Plan.md', 'Ship it.', 'Why?')
    await Promise.all([
      updateComment(root, first.id, { resolved: true }),
      updateComment(root, second.id, { resolved: true }),
      removeComment(root, third.id)
    ])
    const left = await listComments(root, 'Plan.md')
    expect(left.map((c) => [c.body, c.resolved])).toEqual([
      ['When?', true],
      ['Who?', true]
    ])
  })

  it('keeps a comment added while a rename carries the note’s comments', async () => {
    await addComment(root, 'Plan.md', 'Ship it.', 'When?')
    await Promise.all([
      carryComments(root, new Map([['Plan.md', 'Roadmap.md']])),
      addComment(root, 'Other.md', 'Other', 'Stays put.')
    ])
    expect(await bodies('Roadmap.md')).toEqual(['When?'])
    expect(await bodies('Other.md')).toEqual(['Stays put.'])
  })
})
