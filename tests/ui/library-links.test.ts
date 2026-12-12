/**
 * A link copied from the library opens its document (PROGRESS.md decision 267). "Copy a link to this" wrote the
 * path as it stands, `[Soil study.pdf](file:///…/Soil study.pdf)`; a link's address ends at a space, so the note
 * showed brackets and text rather than a link. A `%` in the path, which a click decodes, stopped the click with
 * an error, and nothing opened.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const papers = path.join(dir, 'Papers')
const soil = path.join(papers, 'Soil study 50%.pdf')
const deal = path.join(papers, 'deal-50%off.pdf')

beforeAll(() => {
  writeVault(vault, { 'Reading.md': `# Reading\n\nOld: [the deal](file://${deal})\n\nNew:\n` })
  fs.mkdirSync(papers, { recursive: true })
  for (const file of [soil, deal]) fs.writeFileSync(file, '%PDF-1.4\n%%EOF\n')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const opened = (): string[] =>
  (ok(dir, 'external').external as { kind: string; target: string }[]).filter((e) => e.kind === 'openPath').map((e) => e.target)

const pointOf = (text: string): string =>
  evalIn<string>(`(() => {
    const walker = document.createTreeWalker(document.querySelector('.note[data-focused="true"] .cm-content'), NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.data.indexOf(${JSON.stringify(text)})
      if (at === -1) continue
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + ${text.length})
      const box = range.getBoundingClientRect()
      return Math.round(box.left + box.width / 2) + ',' + Math.round(box.top + box.height / 2)
    }
    return ''
  })()`)

async function openReading(): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify('Reading.md'), '{"keep":true}')
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Reading.md')
  ok(dir, 'run', 'focus-note')
  ok(dir, 'press', 'Mod+Home')
}

describe('a link to a library document (decision 267)', () => {
  let copied = ''

  it('is copied with its path escaped', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(papers))
    ok(dir, 'run', 'library-add-folder')
    ok(dir, 'run', 'view-library')
    await until(() => evalIn<string>("[...document.querySelectorAll('.libcard')].map((c) => c.innerText).join('|')"), (text) => text.includes('Soil study'))
    ok(dir, 'eval', 'navigator.clipboard.writeText = (text) => { window.copiedLink = text; return Promise.resolve() }')
    ok(dir, 'eval', "[...document.querySelectorAll('.libcard')].find((c) => c.innerText.includes('Soil study')).click()")
    await until(() => evalIn<boolean>("document.querySelector('.library__cite button') !== null"), Boolean)
    ok(dir, 'eval', "document.querySelector('.library__cite button').click()")
    copied = await until(() => evalIn<string>("window.copiedLink ?? ''"), (text) => text !== '')
    expect(copied).toContain(`(file://${papers.split('/').map(encodeURIComponent).join('/')}/Soil%20study%2050%25.pdf)`)
  })

  it('opens the document when it is pasted into a note and clicked', async () => {
    await openReading()
    ok(dir, 'press', 'Mod+End')
    ok(dir, 'type', copied.replace(/^\[[^\]]*\]/, '[the soil study]'))
    ok(dir, 'press', 'Mod+Home')
    const point = await until(() => pointOf('the soil study'), (found) => found !== '')
    ok(dir, 'click', point)
    expect(await until(opened, (paths) => paths.length > 0, 5000)).toEqual([soil])
  })

  it('opens the document from a link copied before, whose % starts no escape', async () => {
    await openReading()
    const point = await until(() => pointOf('the deal'), (found) => found !== '')
    ok(dir, 'click', point)
    expect(await until(opened, (paths) => paths.includes(deal), 5000)).toContain(deal)
  })
})
