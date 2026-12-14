/**
 * Renaming a note from its title renames a first heading that was exactly its old name (PROGRESS.md decision 512).
 * That heading is hidden under the title (decision 32); after the rename the two differed, so the old name appeared
 * under the new title. The change is made in the editor, so Undo takes it back, and a heading that says anything
 * else stays.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plans/Old.md': '# Old\n\nBody.\n',
    'Plans/Other.md': '# other\n\nBody.\n',
    'Setext/Readme.md': 'Readme\n======\n\nBody.\n',
    'Setext/Setext Title.md': 'Setext Title\n===\n\nBody.\n',
    'Setext/Gap.md': 'Words\n=====\nBody.\n\n# Words\nBody.\n\nEnd.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const onDisk = (relPath: string): string | null => {
  const file = path.join(vault, relPath)
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
}

async function renameFromTitle(from: string, to: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(from), '{"keep":true}')
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === from, 15_000)
  ok(dir, 'click', 'css=.note[data-focused="true"] .note__title')
  ok(dir, 'press', 'Mod+a')
  ok(dir, 'type', to)
  ok(dir, 'press', 'Enter')
}

describe('renaming from the title (decision 512)', () => {
  it('renames a first heading that was exactly the old name, in the note and on disk', async () => {
    await renameFromTitle('Plans/Old.md', 'New')
    const saved = await until(() => onDisk('Plans/New.md'), (text) => text === '# New\n\nBody.\n', 15_000)
    expect(saved).toBe('# New\n\nBody.\n')
    expect(onDisk('Plans/Old.md')).toBeNull()
    expect(ok(dir, 'doc').content).toBe('# New\n\nBody.\n')
  })

  it('lets Undo take the heading back', async () => {
    expect(ok(dir, 'doc').content).toBe('# New\n\nBody.\n')
    ok(dir, 'click', 'css=.note[data-focused="true"] .cm-content')
    ok(dir, 'press', 'Mod+z')
    await until(() => ok(dir, 'doc').content as string, (text) => text === '# Old\n\nBody.\n', 10_000)
  })

  it('leaves a first heading that says anything else', async () => {
    await renameFromTitle('Plans/Other.md', 'Renamed')
    await until(() => onDisk('Plans/Renamed.md'), (text) => text !== null, 15_000)
    await new Promise((done) => setTimeout(done, 1500))
    expect(onDisk('Plans/Renamed.md')).toBe('# other\n\nBody.\n')
    expect(ok(dir, 'doc').content).toBe('# other\n\nBody.\n')
  })
})

describe('a first heading underlined with `=` (third audit, editor 12)', () => {
  const editorLines = `[...document.querySelectorAll('.note[data-focused="true"] .cm-line')]`
  /** A line's words, without the block handle and fold mark drawn in it. */
  const words = "(line) => line.innerText.replace(/[⠿▾\\n]/g, '').trim()"
  const lines = (): string[] => ok(dir, 'eval', `${editorLines}.map(${words})`).value as string[]

  it('is hidden under the title it repeats, as one written with `#` is', async () => {
    ok(dir, 'call', 'openNote', '"Setext/Readme.md"', '{"keep":true}')
    await until(lines, (shown) => shown.includes('Body.'), 15_000)
    expect(lines()).not.toContain('Readme')
  })

  it('is renamed with the note from its title', async () => {
    await renameFromTitle('Setext/Setext Title.md', 'Setext New')
    const named = (text: string | null): boolean => text?.startsWith('Setext New') ?? false
    expect(await until(() => onDisk('Setext/Setext New.md'), named, 15_000)).toBe('Setext New\n===\n\nBody.\n')
  })

  it('leaves no taller a gap under it than one written with `#`', async () => {
    ok(dir, 'call', 'openNote', '"Setext/Gap.md"', '{"keep":true,"line":8}')
    await until(lines, (shown) => shown.includes('End.'), 15_000)
    /** How far below each heading's top the line after it starts. */
    const gaps = ok(dir, 'eval', `(() => {
      const all = ${editorLines}
      const topsOf = (text) => all.filter((line) => (${words})(line) === text).map((line) => line.getBoundingClientRect().top)
      const body = topsOf('Body.')
      return topsOf('Words').map((top, i) => Math.round(body[i] - top))
    })()`).value as number[]
    expect(gaps.length).toBe(2)
    expect(Math.abs(gaps[0] - gaps[1])).toBeLessThanOrEqual(2)
  })
})
