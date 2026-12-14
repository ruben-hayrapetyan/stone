/**
 * An import runs once at a time and shows that it is running (PROGRESS.md decision 571, the third audit's import 21).
 * Settings › Evernote on a large export left the buttons enabled and showed nothing while it ran, and a second click
 * started a second import alongside: the two wrote every note twice, `Scan 000.md` and `Scan 000 2.md`.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-once-'))
const enex = path.join(from, 'Large.enex')
const NOTES = 300

beforeAll(() => {
  const notes: string[] = []
  for (let n = 0; n < NOTES; n++) {
    const picture = crypto.randomBytes(60_000)
    const hash = crypto.createHash('md5').update(picture).digest('hex')
    const media = `<en-media hash="${hash}" type="image/png"/>`
    const content = `<content><![CDATA[<en-note><div>Page ${n}</div>${media}</en-note>]]></content>`
    const data = `<data encoding="base64">${picture.toString('base64')}</data>`
    const resource = `<resource>${data}<mime>image/png</mime></resource>`
    notes.push(`<note><title>Scan ${String(n).padStart(3, '0')}</title>${content}${resource}</note>`)
  }
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${notes.join('\n')}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const toasts = (): string[] =>
  evalIn<string[]>("[...document.querySelectorAll('.toast')].map((toast) => toast.innerText)")

describe('an import from Settings (third audit, import 21)', () => {
  it('shows that it is running, and a second click while it runs starts no second import', async () => {
    ok(dir, 'press', 'Mod+,')
    evalIn(`(() => {
      const row = [...document.querySelectorAll('.modal--settings .row')]
        .find((row) => row.querySelector('b')?.textContent === 'Import notes')
      const button = [...row.querySelectorAll('button')].find((button) => button.textContent === 'Evernote')
      button.dataset.scenario = 'import-evernote'
      button.scrollIntoView()
    })()`)
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex), '--answer', JSON.stringify(enex))
    ok(dir, 'click', 'css=[data-scenario="import-evernote"]')
    ok(dir, 'click', 'css=[data-scenario="import-evernote"]')
    // Soft, so that a run without the task still counts the notes each import wrote.
    expect.soft(toasts()).toContain('Importing Evernote notes…')
    expect.soft(evalIn<boolean>("document.querySelector('[data-scenario=\"import-evernote\"]').disabled")).toBe(true)
    const done = await until(toasts, (found) => found.some((text) => text.includes('imported into')), 60_000)
    expect(done.filter((text) => text.includes('imported into'))).toEqual([
      `${NOTES} notes imported into Imported/Evernote.`
    ])
    const written = fs.readdirSync(path.join(vault, 'Imported', 'Evernote')).filter((name) => name.endsWith('.md'))
    expect(written).toHaveLength(NOTES)
  }, 90_000)
})
