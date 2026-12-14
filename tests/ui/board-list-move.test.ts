/**
 * A card dragged between the columns of a board grouped by a list moves only the value of the column it left (third
 * audit, views 1). The whole list was written as the column dropped on: `[design, research]` dragged from "design" to
 * "ops" became `[ops]`, and "research" was gone.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Topics/Alpha.md': '---\ntopics: [design, research]\n---\n# Alpha\n',
    'Topics/Gamma.md': '---\ntopics: [ops]\n---\n# Gamma\n',
    'Topics/Single.md': '---\nstage: design\n---\n# Single\n',
    'Topics/Other.md': '---\nstage: ops\n---\n# Other\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const board = (id: string, groupBy: string): string =>
  JSON.stringify({
    id,
    name: id,
    icon: '',
    kind: 'board',
    source: 'notes',
    folder: 'Topics',
    filters: [],
    sorts: [],
    groupBy,
    columns: ['title']
  })

/** Each column's heading and the cards in it, as `design: Alpha`. */
const columns = (): string[] =>
  ok(
    dir,
    'eval',
    `[...document.querySelectorAll('.board__column')].map((column) => column.querySelector('.board__head .eyebrow')
      .textContent + ': ' + [...column.querySelectorAll('.board__card b')].map((b) => b.textContent.trim()).join(','))`
  ).value as string[]

const frontmatterLine = (file: string): string => readFileSync(join(vault, 'Topics', file), 'utf8').split('\n')[1]

describe('a card moved on a board grouped by a list (third audit, canvas-views 1)', () => {
  it('swaps only the value of the column it left, keeping the rest', async () => {
    ok(dir, 'call', 'saveView', board('topics', 'topics'))
    ok(dir, 'run', 'view-views')
    await until(columns, (list) => list.includes('design: Alpha') && list.includes('ops: Gamma'), 15_000)
    const from = `css=.board__column:nth-child(${columns().indexOf('design: Alpha') + 1}) .board__card`
    const to = `css=.board__column:nth-child(${columns().indexOf('ops: Gamma') + 1}) .board__cards`
    ok(dir, 'drag', from, to, '--steps', '10', '--pause', '200')
    await until(() => frontmatterLine('Alpha.md'), (line) => line !== 'topics: [design, research]', 15_000)
    expect(frontmatterLine('Alpha.md')).toBe('topics: [ops, research]')
  })

  it('writes a single value as before', async () => {
    ok(dir, 'call', 'saveView', board('stage', 'stage'))
    await until(columns, (list) => list.includes('design: Single') && list.includes('ops: Other'), 15_000)
    const from = `css=.board__column:nth-child(${columns().indexOf('design: Single') + 1}) .board__card`
    const to = `css=.board__column:nth-child(${columns().indexOf('ops: Other') + 1}) .board__cards`
    ok(dir, 'drag', from, to, '--steps', '10', '--pause', '200')
    await until(() => frontmatterLine('Single.md'), (line) => line !== 'stage: design', 15_000)
    expect(frontmatterLine('Single.md')).toBe('stage: ops')
  })
})
