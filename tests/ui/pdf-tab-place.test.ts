/**
 * A PDF tab keeps its page and zoom while it stays open (PROGRESS.md decision 625, the fourth audit's tabs-windows 7).
 * Read to page 3 at 150 %, a look at a note's tab and back started the paper over at page 1 and 100 %, as the viewer
 * kept them only while it was drawn. A PDF opened afresh in a new tab starts at its first page, as a note starts at
 * its top (decision 611).
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const papers = path.join(dir, 'Papers')
const spec = path.join(papers, 'spec.pdf')

/** A PDF of `pages` pages, each saying its number, with a cross-reference table pdf.js reads as is. */
function pdfOf(pages: number): string {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '']
  const kids: string[] = []
  for (let n = 1; n <= pages; n++) {
    const page = objects.length + 1
    kids.push(`${page} 0 R`)
    const text = `BT /F1 24 Tf 72 700 Td (Page ${n}) Tj ET`
    const font = '<< /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >>'
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${page + 1} 0 R /Resources ${font} >>`)
    objects.push(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`)
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`
  let body = '%PDF-1.4\n'
  const offsets = objects.map((object, i) => {
    const at = body.length
    body += `${i + 1} 0 obj\n${object}\nendobj\n`
    return at
  })
  const xref = body.length
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  body += offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')
  return `${body}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
}

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n' })
  fs.mkdirSync(papers, { recursive: true })
  fs.writeFileSync(spec, pdfOf(3))
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** The page and zoom the PDF in front shows, as `3 150%`. */
const place = (): string =>
  evalIn(`(() => {
    const page = document.querySelector('.panes__pane[data-active="true"] [aria-label="Page number"]')?.value
    const zoom = document.querySelector('.panes__pane[data-active="true"] .pdfview__zoom [aria-selected="true"]')
    return page && zoom ? page + ' ' + zoom.textContent : ''
  })()`)
const pages = (): string =>
  evalIn(`document.querySelector('.panes__pane[data-active="true"] .pdfview__count')?.innerText ?? ''`)

async function openSpec(): Promise<void> {
  ok(dir, 'call', 'openDocument', JSON.stringify(spec), '{"newTab":true}')
  await until(pages, (count) => count.endsWith('/ 3'), 15_000)
}

describe('a PDF tab (decision 625)', () => {
  beforeAll(async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(papers))
    ok(dir, 'run', 'library-add-folder')
    const indexed = (): boolean => evalIn(`window.__stoneControl.invoke('state', [['documents']])
      .then((reply) => reply.value.documents.some((d) => d.name.startsWith('spec')))`)
    await until(indexed, Boolean, 15_000)
    ok(dir, 'run', 'view-notes')
    ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"keep":true}')
  })

  it('comes back at the page and zoom it was left at when its tab is shown again', async () => {
    await openSpec()
    ok(dir, 'click', 'css=.panes__pane[data-active="true"] [aria-label="Next page"]')
    ok(dir, 'click', 'css=.panes__pane[data-active="true"] [aria-label="Next page"]')
    ok(dir, 'click', 'css=.panes__pane[data-active="true"] .pdfview__zoom >> text=150%')
    await until(place, (now) => now === '3 150%')
    ok(dir, 'click', 'css=[role=tab][data-tip="Home.md"]')
    await until(() => ok(dir, 'state').activeRelPath, (open) => open === 'Home.md')
    ok(dir, 'click', 'css=[role=tab][data-tip*="spec"]')
    await until(pages, (count) => count.endsWith('/ 3'))
    await new Promise((done) => setTimeout(done, 300))
    expect(place()).toBe('3 150%')
  })

  it('starts at its first page when opened afresh in a new tab', async () => {
    ok(dir, 'run', 'close-tab')
    await until(() => ok(dir, 'state').activeRelPath, (open) => open === 'Home.md')
    await openSpec()
    await new Promise((done) => setTimeout(done, 300))
    expect(place()).toBe('1 100%')
  })
})
