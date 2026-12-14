/**
 * A clipped or imported page's `data:` picture is written to the attachments folder and linked (PROGRESS.md decision
 * 499). It came into the note as written, so a large picture was one enormous line; an icon stays as it is. One whose
 * base64 was wrapped, whose kind carried a charset, or whose words held brackets still stayed (decision 566).
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, freePort, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
// A port of its own, which the system says is free, as the app starts (decision 607).
let port = 0
const token = 'scenario-token'
const exported = path.join(dir, 'exported')
const big = Buffer.alloc(4096, 9)
const icon = Buffer.alloc(40, 3).toString('base64')

beforeAll(async () => {
  port = await freePort()
  writeVault(exported, { 'Report.md': `# Report\n\n![graph](data:image/png;base64,${big.toString('base64')})\n` })
  const settings = { clipperEnabled: true, clipperPort: port, clipperToken: token }
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify(settings))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

async function clipped(title: string, html: string): Promise<string> {
  const running = (): boolean =>
    (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
  await until(running, (yes) => yes, 15_000)
  const response = await fetch(`http://127.0.0.1:${port}/clip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
    body: JSON.stringify({ title, url: 'https://x.com/chart', html })
  })
  const { relPath } = (await response.json()) as { relPath: string }
  return fs.readFileSync(path.join(vault, relPath), 'utf8')
}

/** The bytes of the file a picture link in the note leads to, by the link's words as written. */
function linkedBytes(note: string, alt: string): Buffer {
  const link = new RegExp(String.raw`!\[${alt.replace(/[\\[\]]/g, '\\$&')}\]\(/([^)]+)\)`).exec(note)
  expect(link, note.slice(0, 300)).not.toBeNull()
  return fs.readFileSync(path.join(vault, decodeURIComponent(link![1])))
}

describe('a data: picture in a clip or an import (decision 499)', () => {
  it('is written as a file from a clip, and an icon stays', async () => {
    const html = `<p>Sales</p><img alt="chart" src="data:image/png;base64,${big.toString('base64')}">` +
      `<img alt="dot" src="data:image/png;base64,${icon}">`
    const note = await clipped('Chart', html)
    expect(linkedBytes(note, 'chart').equals(big)).toBe(true)
    expect(note).toContain(`![dot](data:image/png;base64,${icon})`)
  })

  it('is written as a file from an import', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Report.md'), 'utf8')
    expect(linkedBytes(note, 'graph').equals(big)).toBe(true)
  })
})

describe('a data: picture written in other ways (third audit, import 16)', () => {
  it('is written as a file from a clip when wrapped, given a charset, or described with brackets', async () => {
    const wrapped = big.toString('base64').replace(/.{76}/g, '$&\n') + '\n'
    const html =
      `<img alt="Wrapped" src="data:image/png;base64,${wrapped}">` +
      `<img alt="Charset" src="data:image/png;charset=utf-8;base64,${big.toString('base64')}">` +
      `<img alt="Figure [1] sales" src="data:image/jpeg;base64,${big.toString('base64')}">`
    const note = await clipped('Data', html)
    expect(linkedBytes(note, 'Wrapped').equals(big)).toBe(true)
    expect(linkedBytes(note, 'Charset').equals(big)).toBe(true)
    expect(linkedBytes(note, 'Figure \\[1\\] sales').equals(big)).toBe(true)
    expect(Math.max(...note.split('\n').map((line) => line.length))).toBeLessThan(200)
  })
})
