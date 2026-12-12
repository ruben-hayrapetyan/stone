/**
 * Following a link to a picture, a film, a sound or a PDF opens it as its card does, and a link to any other file says
 * why it does not (PROGRESS.md decision 371, answering the open question). A markdown link to a file did nothing, and
 * `[[paper.pdf]]` told you to embed it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const put = (relPath: string, data: string): void => {
  fs.mkdirSync(path.dirname(path.join(vault, relPath)), { recursive: true })
  fs.writeFileSync(path.join(vault, relPath), data)
}

beforeAll(() => {
  const links = 'See [the paper](Docs/paper.pdf), [[paper.pdf]], [the script](Tools/run.sh) and [[gone.pdf]].'
  writeVault(vault, { 'Links.md': `# Links\n\n${links}\n` })
  put('Docs/paper.pdf', '%PDF-1.4\n%%EOF\n')
  put('Tools/run.sh', '#!/bin/sh\necho hello\n')
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
  ok(dir, 'run', 'focus-tree')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const toasts = (): string =>
  evalIn<string>("[...document.querySelectorAll('.toast')].map((toast) => toast.innerText).join('\\n')")
const paper = { kind: 'openPath', target: expect.stringMatching(/[\\/]Docs[\\/]paper\.pdf$/) }
const click = (link: string): { external: unknown[] } =>
  ok(dir, 'click', `css=.note[data-focused="true"] ${link}`).events as { external: unknown[] }

describe('following a link to a file (decision 371)', () => {
  it('opens a PDF named by its path', () => {
    expect(click('[data-href="Docs/paper.pdf"]').external).toEqual([paper])
  })

  it('opens a PDF named alone, from wherever the vault has it', () => {
    expect(click('[data-wikilink="paper.pdf"]').external).toEqual([paper])
  })

  it('does not open a script, and says why', async () => {
    expect(click('[data-href="Tools/run.sh"]').external).toEqual([])
    const said = await until(toasts, (text) => text.includes('not "run.sh"'))
    expect(said).toContain('Stone opens pictures, films, sounds and PDFs, and not "run.sh".')
  })

  it('says when the vault has no such file', async () => {
    expect(click('[data-wikilink="gone.pdf"]').external).toEqual([])
    expect(await until(toasts, (text) => text.includes('gone.pdf'))).toContain('There is no "gone.pdf" in the vault.')
  })
})
