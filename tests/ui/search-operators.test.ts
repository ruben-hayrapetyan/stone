/**
 * The vault search takes every operator, a `-` before one, and a name or a word in either Unicode form (third audit,
 * files-search 4, 5 and 6). `tag:proj tag:home` listed notes without #home, `tea -path:Notes` listed the notes in
 * Notes, and `file:Señor`, `niño` and the tree's filter `señor` missed a note named and written with a combining
 * tilde.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const nfd = (text: string): string => text.normalize('NFD')

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '# Plan\n\nAn intro, written at home. #proj\n',
    'Home.md': '# Home\n\nAn intro. #proj #home\n',
    'Notes/Kettle.md': '# Kettle\n\nGreen tea.\n',
    'Projects/Tea.md': '# Tea\n\nBlack tea.\n',
    [nfd('Notes/Señor.md')]: nfd('# Señor\n\nEl niño juega.\n')
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const found = (query: string): string[] => {
  const js = `window.stone.search.query(${JSON.stringify(query)}, {}).then((hits) => hits.map((hit) => hit.relPath))`
  return evalIn<string[]>(js).map((relPath) => relPath.normalize('NFC')).sort()
}

describe('the vault search’s operators (third audit, files-search 5 and 6)', () => {
  it('takes a second tag: as an operator, so a note must hold both', () => {
    expect(found('tag:proj tag:home')).toEqual(['Home.md'])
  })

  it('leaves out the notes a -path: names', () => {
    expect(found('tea')).toEqual(['Notes/Kettle.md', 'Projects/Tea.md'])
    expect(found('tea -path:Notes')).toEqual(['Projects/Tea.md'])
    expect(found('intro -tag:home')).toEqual(['Plan.md'])
  })
})

describe('a name and a word in the other Unicode form (third audit, files-search 4)', () => {
  it('are found by the vault search', () => {
    expect(found('file:Señor')).toEqual(['Notes/Señor.md'])
    expect(found('niño')).toEqual(['Notes/Señor.md'])
  })

  it('are found by the tree’s filter', async () => {
    ok(dir, 'run', 'view-notes')
    ok(dir, 'click', 'label=Search notes')
    ok(dir, 'type', 'señor')
    const rows = (): string[] =>
      evalIn<string[]>("[...document.querySelectorAll('.sidebar__list [role=treeitem]')].map((row) => row.textContent)")
        .map((text) => text.normalize('NFC'))
    expect(await until(rows, (shown) => shown.some((text) => text.includes('Señor')), 5000).catch(rows)).toEqual(
      expect.arrayContaining([expect.stringContaining('Señor')])
    )
  })
})
