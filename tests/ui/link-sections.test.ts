/**
 * `[[Note#` lists the note's headings and `[[Note#^` its blocks, as Obsidian's do (PROGRESS.md decision 552, the
 * third audit's editor 14). After the `#` the list offered the vault's tags, and Enter wrote `[[Target#a]]`, a heading
 * no note had.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Target.md': '# Target\n\n## Section one\n\nA paragraph worth pointing at. ^ab-1\n\n## Second part\n\nMore.\n',
    'Tagged.md': 'Filed under #a and #tag.\n',
    'Plain.md': 'See \n\nAlso \n'
  })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Plain.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The labels the suggestion list shows. */
const LABELS = `[...document.querySelectorAll('.cm-tooltip-autocomplete li .cm-completionLabel')]`
const listed = (): string[] => ok(dir, 'eval', `${LABELS}.map((e) => e.textContent)`).value as string[]

async function typeAt(words: string, text: string): Promise<void> {
  ok(dir, 'run', 'focus-note')
  const content = ok(dir, 'doc').content as string
  const at = content.indexOf(words) + words.length
  ok(dir, 'select', String(at), String(at))
  ok(dir, 'type', text)
}

describe('a link to a part of a note (third audit, editor 14)', () => {
  it('lists the note’s headings after `#`, not the vault’s tags, and writes the one picked', async () => {
    await typeAt('See ', '[[Target#')
    expect(await until(listed, (found) => found.length === 3, 15_000).catch(listed)).toEqual([
      'Target',
      'Section one',
      'Second part'
    ])
    ok(dir, 'type', 'Sec')
    const filtered = await until(listed, (found) => found.length === 2, 10_000).catch(listed)
    expect(filtered).toEqual(['Section one', 'Second part'])
    ok(dir, 'press', 'Enter')
    await until(() => ok(dir, 'doc').content as string, (text) => text.startsWith('See [[Target#Section one]]'), 10_000)
  })

  it('lists its blocks after `#^`, and writes the id picked', async () => {
    await typeAt('Also ', '[[Target#^')
    expect(await until(listed, (found) => found.length === 1, 15_000).catch(listed)).toEqual(['ab-1'])
    ok(dir, 'press', 'Enter')
    const content = (): string => ok(dir, 'doc').content as string
    expect(await until(content, (text) => text.includes('Also [[Target#^ab-1]]'))).toContain('Also [[Target#^ab-1]]')
  })
})
