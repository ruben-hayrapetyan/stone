/**
 * Renaming a tag or a note changes a note with Windows line endings as it would the same note with plain ones
 * (PROGRESS.md decision 273). The rename read the file as it was, so a line ending in `\r` opened no code block and
 * was no `tags:` key: the tag was renamed inside a code block but not in the frontmatter, and a link inside a code
 * block was rewritten.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const GARDEN = ['---', 'tags:', '  - garden', '---', '', '#garden notes on [[Old]]', '', '```', '#garden [[Old]]', '```', ''].join('\r\n')
const onDisk = (): string => fs.readFileSync(path.join(vault, 'Garden.md'), 'utf8')

beforeAll(() => {
  writeVault(vault, { 'Garden.md': GARDEN, 'Old.md': '# Old\r\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a note with Windows line endings (decision 273)', () => {
  it('has a renamed tag renamed in its frontmatter and text, and not in its code block', async () => {
    await until(() => evalIn<{ tag: string }[]>('window.stone.vault.tags()').map((entry) => entry.tag), (tags) => tags.includes('garden'))
    evalIn('window.stone.vault.renameTag("garden", "yard")')
    expect(onDisk()).toBe(GARDEN.replace('  - garden', '  - yard').replace('#garden notes', '#yard notes'))
  })

  it('has a renamed note’s link rewritten outside its code block only', async () => {
    evalIn('window.stone.notes.rename("Old.md", "New")')
    const written = await until(onDisk, (text) => text.includes('[[New]]'), 5000)
    expect(written).toBe(GARDEN.replace('  - garden', '  - yard').replace('#garden notes on [[Old]]', '#yard notes on [[New]]'))
  })
})
