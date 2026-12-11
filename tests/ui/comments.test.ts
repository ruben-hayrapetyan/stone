/**
 * Commenting on selected text (PROGRESS.md decision 188). The panel asks you to
 * select text in the note and then comment on it, but it read the page's
 * selection when Comment was pressed, and by then typing the comment had moved
 * that selection into the comment box: the comment was saved quoting nothing.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const TEXT = '# Plan\n\nShip the beta on Friday.\n'

beforeAll(() => {
  writeVault(vault, { 'Plan.md': TEXT })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Saved {
  relPath: string
  anchor: string
  body: string
}

const saved = (): Saved[] => {
  const file = path.join(vault, '.stone', 'comments.json')
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Saved[]) : []
}

describe('commenting on selected text', () => {
  it('quotes the text selected in the note, after the comment is typed in its box (decision 188)', async () => {
    ok(dir, 'call', 'openNote', '"Plan.md"', '{"keep":true}')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Plan.md')
    ok(dir, 'run', 'focus-note')
    const from = TEXT.indexOf('the beta')
    ok(dir, 'select', String(from), String(from + 'the beta'.length))
    ok(dir, 'run', 'show-comments')
    ok(dir, 'click', 'css=.comment__input')
    ok(dir, 'type', 'Too soon?')
    ok(dir, 'click', 'css=.comment__compose >> text=Comment')
    await until(saved, (comments) => comments.length === 1, 10_000)
    expect(saved()[0]).toMatchObject({ relPath: 'Plan.md', anchor: 'the beta', body: 'Too soon?' })
    await until(() => ok(dir, 'eval', `document.querySelector('.comment__anchor')?.textContent ?? ''`).value, (quote) => quote === 'the beta')
  })
})
