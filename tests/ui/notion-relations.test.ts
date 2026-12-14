/**
 * A Notion relation comes in as links to where its pages went, which Stone reads as a relation (PROGRESS.md decision
 * 561, the third audit's import 11). The HTML export's relation `Project`, a link to the page "Budget (2024)", came in
 * as `project: Budget (2024)`, with no link and no backlink.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'exported')
const HASH = '0123456789abcdef0123456789abcdef'
const TASKS = `Tasks ${HASH.slice(0, 31)}1`

const page = (title: string, properties: string): string =>
  `<html><body><article><header><h1 class="page-title">${title}</h1>` +
  `<table class="properties"><tbody>${properties}</tbody></table></header>` +
  `<div class="page-body"><p>Body of ${title}.</p></div></article></body></html>`

beforeAll(() => {
  writeVault(exported, {
    [`Budget (2024) ${HASH}.html`]: page('Budget (2024)', ''),
    [`${TASKS}.csv`]: 'Name,Project\nFix bug,Budget (2024)\n',
    [`${TASKS}/Fix bug ${HASH.slice(0, 31)}2.html`]: page(
      'Fix bug',
      '<tr class="property-row property-row-relation"><th>Project</th><td>' +
        `<a href="../Budget%20(2024)%20${HASH}.html"><img class="icon" src="x.svg"/>Budget (2024)</a></td></tr>`
    )
  })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a Notion relation (third audit, import 11)', () => {
  it('comes in as a link to where its page went, which Stone reads as a relation', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Tasks', 'Fix bug.md'), 'utf8')
    expect(note).toMatch(/^---\nproject: '\[\[Imported\/Budget \(2024\)\|Budget \(2024\)\]\]'\n---\n/)
    const relations = (): unknown[] => ok(dir, 'eval', 'window.stone.vault.relations()').value as unknown[]
    expect(await until(relations, (found) => found.length > 0, 15_000).catch(relations)).toEqual([
      { from: 'Imported/Tasks/Fix bug.md', property: 'project', to: 'Imported/Budget (2024).md' }
    ])
  })
})
