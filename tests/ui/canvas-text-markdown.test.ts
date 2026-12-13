/**
 * A canvas text card is drawn as markdown, as Obsidian draws it, and editing it shows the source (PROGRESS.md
 * decision 510). It showed what was typed as it was typed, `# Goals` and `**Ship**` included; drawn, it keeps the
 * lines it was typed on. Its HTML is text, as in a note, and a click on a link in it is kept from moving the window,
 * as a web page's card is (decision 322).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const SOURCE = [
  '# Goals',
  '',
  '**Ship** it, with `code`',
  '',
  '- one',
  '- two',
  '',
  '[site](https://example.com/plans) and <img src=x onerror="window.__drawn = true">'
].join('\n')

beforeAll(() => {
  const card = { id: 'plan', type: 'text', text: SOURCE, x: 0, y: 0, width: 360, height: 260 }
  const lines = { id: 'lines', type: 'text', text: 'Just words, on two\nlines.', x: 400, y: 0, width: 240, height: 120 }
  writeVault(vault, { 'Plans.canvas': JSON.stringify({ nodes: [card, lines], edges: [] }) })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Report {
  events: { toasts: unknown[]; external: unknown[] }
}

const CARD = `document.querySelector('[data-node-id="plan"]')`
const evaluate = (script: string): unknown => ok(dir, 'eval', script).value

describe('a canvas text card (decision 510)', () => {
  it('is drawn as markdown: a heading, bold, code, a list and a link', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => evaluate(`${CARD}?.querySelector('h1')?.textContent ?? null`), (found) => found !== null, 15_000)
    const drawn = evaluate(`(() => { const card = ${CARD}; return {
      heading: card.querySelector('h1').textContent,
      bold: card.querySelector('strong').textContent,
      code: card.querySelector('code').textContent,
      items: [...card.querySelectorAll('li')].map((item) => item.textContent.trim()),
      link: card.querySelector('a').getAttribute('href')
    } })()`)
    expect(drawn).toEqual({
      heading: 'Goals',
      bold: 'Ship',
      code: 'code',
      items: ['one', 'two'],
      link: 'https://example.com/plans'
    })
  })

  it('keeps the lines it was typed on', () => {
    const drawn = evaluate(`document.querySelector('[data-node-id="lines"] .cnode__text').innerHTML`)
    expect(drawn).toBe('<p>Just words, on two<br>\nlines.</p>')
  })

  it('shows HTML written in it as text, as a note does', () => {
    expect(evaluate(`${CARD}.querySelector('img') === null && window.__drawn === undefined`)).toBe(true)
    expect(evaluate(`${CARD}.textContent.includes('<img src=x')`)).toBe(true)
  })

  it('keeps a click on its link from opening the page or moving the window', () => {
    const address = evaluate('location.href')
    const report = ok(dir, 'click', 'css=[data-node-id="plan"] a') as Report
    expect(report.events.external).toEqual([])
    expect(evaluate('location.href')).toBe(address)
  })

  it('shows its source while edited, and is drawn again once left', async () => {
    ok(dir, 'click', 'css=[data-node-id="plan"] h1', '--double')
    const editing = await until(
      () => evaluate(`${CARD}.querySelector('textarea')?.value ?? null`),
      (found) => found !== null,
      10_000
    )
    expect(editing).toBe(SOURCE)
    ok(dir, 'press', 'Escape')
    const heading = (): unknown => evaluate(`${CARD}.querySelector('h1')?.textContent ?? null`)
    expect(await until(heading, Boolean, 10_000)).toBe('Goals')
    const saved = JSON.parse(readFileSync(join(vault, 'Plans.canvas'), 'utf8')) as { nodes: { text: string }[] }
    expect(saved.nodes[0].text).toBe(SOURCE)
  })
})
