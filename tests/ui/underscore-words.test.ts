/**
 * An underscore inside a word in any alphabet is not emphasis (PROGRESS.md decision 280). A word's edge was read as
 * `\w`, which knows only A to Z, so Clear formatting made "мой_файл_тест" into "мойфайлтест", and a note headed so
 * was titled without its underscores.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = '# мой_файл_тест\n\nФайл мой_файл_тест и **жирный**.\n'
const LINE = 'Файл мой_файл_тест и **жирный**.'

beforeAll(() => {
  writeVault(vault, { 'Files.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Files.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const BUTTON = '.seltoolbar__btn[aria-label="Clear formatting"]'

describe('an underscore inside a Cyrillic word (decision 280)', () => {
  it('stays in the note’s title', async () => {
    const notes = await until(
      () => ok(dir, 'eval', 'window.stone.notes.list()').value as { relPath: string; title: string }[],
      (list) => list.some((note) => note.relPath === 'Files.md')
    )
    expect(notes.find((note) => note.relPath === 'Files.md')?.title).toBe('мой_файл_тест')
  })

  it('stays through Clear formatting, which takes the bold off', async () => {
    ok(dir, 'run', 'focus-note')
    const start = NOTE.indexOf(LINE)
    ok(dir, 'select', String(start), String(start + LINE.length))
    await until(() => ok(dir, 'eval', `!document.querySelector('${BUTTON}')?.closest('.seltoolbar')?.hidden`).value as boolean, (shown) => shown)
    ok(dir, 'click', `css=${BUTTON}`)
    const text = await until(() => ok(dir, 'doc', 'Files.md').content as string, (content) => !content.includes('**'), 10_000)
    expect(text).toBe('# мой_файл_тест\n\nФайл мой_файл_тест и жирный.\n')
  })
})
