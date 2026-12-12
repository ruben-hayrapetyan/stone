/**
 * The tags an Evernote import or a clip writes read back as they were given (PROGRESS.md decision 344). Both wrote
 * them bare into `tags: [...]`: Evernote's `R&amp;D` came in undecoded, and a tag starting with `#` turned the rest
 * of the line into a comment, which broke the note's frontmatter and lost every tag in it.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-written-tags-'))
const enex = path.join(from, 'Work.enex')
// A port of its own, so the settings scenario's clipper on the default one cannot answer.
const port = 44_000 + Math.floor(Math.random() * 2000)
const token = 'scenario-token'

beforeAll(() => {
  const tags = ['R&amp;D', '#urgent', '2026-01-05'].map((tag) => `<tag>${tag}</tag>`).join('')
  const content = '<content><![CDATA[<en-note><div>Budget</div></en-note>]]></content>'
  const note = `<note><title>Plans</title>${content}${tags}</note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  const settings = { clipperEnabled: true, clipperPort: port, clipperToken: token }
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify(settings))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

const tags = (): string[] =>
  (ok(dir, 'eval', 'window.stone.vault.tags()').value as { tag: string }[]).map((t) => t.tag).sort()

describe('the tags an import or a clip writes (decision 344)', () => {
  it('read back from an Evernote note as Evernote named them', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')")
    expect(await until(tags, (found) => found.length > 0, 15_000)).toEqual(['2026-01-05', 'R&D', 'urgent'])
  })

  it('read back from a clip as it sent them', async () => {
    const running = (): boolean =>
      (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
    await until(running, (yes) => yes, 15_000)
    const response = await fetch(`http://127.0.0.1:${port}/clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
      body: JSON.stringify({ title: 'Guide', url: 'https://example.org/', text: 'Read it.', tags: ['#web', 'null'] })
    })
    expect(response.status).toBe(200)
    expect(await until(tags, (found) => found.includes('web'), 15_000)).toEqual([
      '2026-01-05',
      'R&D',
      'null',
      'urgent',
      'web'
    ])
  })
})
