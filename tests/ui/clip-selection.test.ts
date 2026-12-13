/**
 * A clipped selection of a table's rows or a list's items (PROGRESS.md decision 406). A browser copies a selection
 * from the element it lies within, so rows selected inside a table came without the table, and items inside a
 * numbered list without the list: the clip's cells came in as paragraphs, the grid lost, and its items as bullets,
 * their numbers lost. Lines selected inside a code block came without the block, and ran together as one line
 * (decision 407). A picture selected alone has no words, and the whole page came in instead (decision 414). The
 * bookmarklet runs here in Stone's own page, which is a browser's, against a table, a list, code and a picture it
 * builds there, with a selection made as a reader makes one; what it sends is then posted to Stone's clipper, as
 * the browser posts it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
// A port of its own, so the settings scenario's clipper on the default one cannot answer.
const port = 48_000 + Math.floor(Math.random() * 2000)
const token = 'scenario-token'

beforeAll(() => {
  const settings = { clipperEnabled: true, clipperPort: port, clipperToken: token }
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify(settings))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/**
 * The HTML the bookmarklet sends from `page` with what `select` sets `range` to, run in Stone's page. Its post is
 * caught there, and never answered, so it shows no message.
 */
async function sent(page: string, select: string): Promise<string> {
  const status = (): { running: boolean; bookmarklet: string } =>
    ok(dir, 'eval', 'window.stone.clipper.status()').value as never
  const { bookmarklet } = await until(status, (found) => found.running, 15_000)
  const script = decodeURIComponent(bookmarklet.slice('javascript:'.length))
  const run = `(() => {
    const host = document.createElement('div')
    // Selectable, as a web page is; Stone's own page is not, and a selection there reads as no words.
    host.style.userSelect = 'text'
    host.innerHTML = ${JSON.stringify(page)}
    document.body.appendChild(host)
    const range = document.createRange()
    ${select}
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    let posted = ''
    const fetchBefore = window.fetch
    window.fetch = (_address, request) => {
      posted = JSON.parse(request.body).html
      return new Promise(() => {})
    }
    try {
      ${script}
    } finally {
      window.fetch = fetchBefore
      selection.removeAllRanges()
      host.remove()
    }
    return posted
  })()`
  return ok(dir, 'eval', run).value as string
}

/** The note Stone's clipper makes of `html`. */
async function clip(title: string, html: string): Promise<string> {
  const response = await fetch(`http://127.0.0.1:${port}/clip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
    body: JSON.stringify({ title, url: `https://x.com/${title.toLowerCase()}`, html })
  })
  const { relPath } = (await response.json()) as { relPath: string }
  return fs.readFileSync(path.join(vault, relPath), 'utf8')
}

describe('a clipped selection of a table’s rows (decision 406)', () => {
  it('keeps the table', async () => {
    const page = '<table><tr><th>Name</th><th>Qty</th></tr><tr><td>Apples</td><td>3</td></tr></table>'
    const select = "range.setStart(host.querySelector('th'), 0); range.setEnd(host.querySelectorAll('td')[1], 1)"
    const html = await sent(page, select)
    expect(await clip('Rows', html)).toContain('| Name | Qty |\n| --- | --- |\n| Apples | 3 |')
  })
})

describe('a clipped selection of a numbered list’s items (decision 406)', () => {
  it('keeps their numbers', async () => {
    const page = '<ol start="3"><li>Three</li><li>Four</li><li>Five</li></ol>'
    const select = "const items = host.querySelectorAll('li'); range.setStart(items[0], 0); range.setEnd(items[1], 1)"
    const html = await sent(page, select)
    expect(await clip('Items', html)).toContain('3. Three\n4. Four')
  })
})

describe('a clipped selection of a code block’s lines (decision 407)', () => {
  it('keeps them a code block, in its language', async () => {
    const page = '<pre><code class="language-python"><span>a = 1\nb = 2</span>\nc = 3\n</code></pre>'
    const select = "const code = host.querySelector('code'); range.setStart(code, 0); range.setEnd(code, 2)"
    expect(await clip('Code', await sent(page, select))).toContain('```python\na = 1\nb = 2\nc = 3\n```')
  })

  it('keeps them so when they lie within one stretch of its text', async () => {
    const page = '<pre><code>first()\nsecond()\nthird()</code></pre>'
    const select = "const text = host.querySelector('code').firstChild; range.setStart(text, 0); range.setEnd(text, 17)"
    expect(await clip('Lines', await sent(page, select))).toContain('```\nfirst()\nsecond()\n```')
  })
})

describe('a clipped selection of a picture alone (decision 414)', () => {
  it('comes in as that picture, not the page around it', async () => {
    const page = '<p>Words before.</p><img src="https://x.com/chart.png" alt="Chart"><p>Words after.</p>'
    const note = await clip('Chart', await sent(page, "range.selectNode(host.querySelector('img'))"))
    expect(note).toContain('![Chart](https://x.com/chart.png)')
    expect(note).not.toContain('Words')
  })
})

describe('a clipped selection of words in a paragraph (decision 406)', () => {
  it('comes in as those words, as before', async () => {
    const page = '<p>Hello <b>big</b> world</p>'
    const select = "const words = host.querySelector('p'); range.setStart(words, 1); range.setEnd(words, 3)"
    const html = await sent(page, select)
    expect(await clip('Words', html)).toContain('**big** world')
  })
})
