/**
 * An import points a link or a picture at where its page or file went however its address is written (PROGRESS.md
 * decision 557, the third audit's import 6 and 8): with brackets in it, as Notion leaves a title's brackets, in angle
 * brackets, or with a title. Each was left pointed into the export: following Home's link to "Budget (2024)" made a
 * new, empty note, and the pictures showed "Missing".
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const notion = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-brackets-'))
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-pictures-'))
const HASH = '0123456789abcdef0123456789abcdef'

beforeAll(() => {
  writeVault(notion, {
    [`Home ${HASH}.md`]: `# Home\n\nSee [Budget (2024)](Budget%20(2024)%20${HASH}.md).\n`,
    [`Budget (2024) ${HASH}.md`]: `# Budget (2024)\n\n![](Budget%20(2024)%20${HASH}/chart.png)\n`,
    [`Budget (2024) ${HASH}/chart.png`]: 'chart'
  })
  writeVault(folder, {
    'Pictures2.md':
      '![](<assets/angle two.png>)\n\n![chart](assets/titled2.png "The chart")\n\n![](img/Screenshot%20(2).png)\n',
    'assets/angle two.png': 'angle',
    'assets/titled2.png': 'titled',
    'img/Screenshot (2).png': 'shot'
  })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(notion, { recursive: true, force: true })
  fs.rmSync(folder, { recursive: true, force: true })
})

const note = (relPath: string): string => fs.readFileSync(path.join(vault, relPath), 'utf8')

/** Each picture's address in a note, and whether it names a file in the vault. */
function pictures(relPath: string): [string, boolean][] {
  return [...note(relPath).matchAll(/!\[[^\]]*\]\((\S+)(?: "[^"]*")?\)/g)].map(([, address]) => [
    address,
    fs.existsSync(path.join(vault, decodeURIComponent(address)))
  ])
}

describe('addresses an import points at what came (third audit, import 6 and 8)', () => {
  it('a Notion link and picture with brackets in the address', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(notion))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported/Notion')")
    expect(note('Imported/Notion/Home.md')).toContain('See [[Imported/Notion/Budget (2024)|Budget (2024)]].')
    expect(pictures('Imported/Notion/Budget (2024).md').map(([, there]) => there)).toEqual([true])
    ok(dir, 'call', 'openNote', JSON.stringify('Imported/Notion/Home.md'))
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'click', 'css=.note[data-focused="true"] [data-wikilink]')
    const active = (): string => ok(dir, 'state', 'activeRelPath').activeRelPath as string
    expect(await until(active, (open) => open !== 'Imported/Notion/Home.md')).toBe('Imported/Notion/Budget (2024).md')
  })

  it('pictures in angle brackets, with a title, or with brackets in the path', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(folder))
    ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported/Assets')")
    expect(pictures('Imported/Assets/Pictures2.md').map(([, there]) => there)).toEqual([true, true, true])
    expect(note('Imported/Assets/Pictures2.md')).toContain('titled2.png "The chart")')
  })
})
