/**
 * An HTML comment is an aside (PROGRESS.md decision 486). A task parked in `<!-- -->` added to the note's tasks, and
 * a link or tag in one counted toward backlinks and the tag list, though no reader of the note saw it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '# Plan\n',
    'Notes.md': [
      '# Notes',
      '',
      '- [ ] real task',
      '<!--',
      '- [ ] parked task',
      '[[Plan]] #parked',
      '-->',
      '<!-- [[Plan]] #hidden -->',
      ''
    ].join('\n')
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Indexed {
  relPath: string
  taskCount: number
  links: string[]
  tags: string[]
}

describe('a note with HTML comments (decision 486)', () => {
  it('counts no task, link or tag inside them', async () => {
    const notes = await until(
      () => ok(dir, 'eval', 'window.stone.notes.list()').value as Indexed[],
      (list) => list.some((note) => note.relPath === 'Notes.md')
    )
    const { taskCount, links, tags } = notes.find((note) => note.relPath === 'Notes.md')!
    expect({ taskCount, links, tags }).toEqual({ taskCount: 1, links: [], tags: [] })
  })

  it('shows the one task under its title', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Notes.md'))
    const subline = await until(
      () => ok(dir, 'eval', "document.querySelector('.note__subline')?.innerText ?? ''").value as string,
      (text) => text.includes('tasks'),
      5000
    )
    expect(subline).toContain('0/1 tasks')
  })
})
