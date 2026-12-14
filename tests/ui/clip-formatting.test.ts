/**
 * A clipped page keeps formatting inside formatting, a link's bold, and its underline, superscripts and subscripts
 * (PROGRESS.md decision 372). Each mark was read alone, so `<b>bold <i>both</i></b>` came in without its italics,
 * and `H<sub>2</sub>O` as "H2O". The clip is posted to Stone's own clipper on this machine, as the bookmarklet
 * posts it. A film came in as the words for a browser that cannot play it, with nothing leading to it (decision
 * 374), a code block whose lines a `<br>` divided came in as one line (decision 375), a task list lost its
 * checkboxes (decision 381), a reply's own words after the quote it answered fell out of its quote (decision
 * 383), a title holding a logo ended at the logo (decision 384), what the page hid came in as words (decision
 * 386), code lost its blank lines and its first line's indent (decision 387), code set beside its line numbers
 * brought the numbers in as code of their own (decision 388), a README's code lost the language GitHub names
 * around it (decision 389), a README's alert came in as a paragraph naming its kind (decision 390), a page
 * wrapped in a form came in empty (decision 394), an equation came in three times over (decision 398), a card's
 * title ran into its summary as one link's words (decision 399), a link that runs the page's script came in as
 * a link (decision 400), code from an Astro or a Next.js blog lost the language it names (decision 401), a mark
 * around whole paragraphs ran them together (decision 403), an equation MathJax 2 drew came in twice over
 * without its TeX (decision 404), a table's values after a cell spanning columns or rows moved a column over
 * (decision 411), a quotation lost the quote marks a browser draws for it (decision 413), and a paragraph indented
 * with no-break spaces came in as code (decision 563).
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

async function clipped(title: string, html: string): Promise<string> {
  const running = (): boolean =>
    (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
  await until(running, (yes) => yes, 15_000)
  const response = await fetch(`http://127.0.0.1:${port}/clip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
    body: JSON.stringify({ title, url: `https://x.com/${title.toLowerCase()}`, html })
  })
  const { relPath } = (await response.json()) as { relPath: string }
  return relPath
}

const clip = async (title: string, html: string): Promise<string> =>
  fs.readFileSync(path.join(vault, await clipped(title, html)), 'utf8')

describe('a clipped page’s formatting (decision 372)', () => {
  it('keeps marks inside marks and inside links, and underline, superscripts and subscripts', async () => {
    const html =
      '<p><b>Water <i>is</i></b> H<sub>2</sub>O, <u>always</u>, as ' +
      '<a href="https://x.com/w"><b>this</b> page</a> says<sup>1</sup>.</p>'
    const note = await clip('Water', html)
    expect(note).toContain(
      '**Water *is*** H<sub>2</sub>O, <u>always</u>, as [**this** page](https://x.com/w) says<sup>1</sup>.'
    )
  })
})

describe('a clipped paragraph indented with no-break spaces (decision 563)', () => {
  it('stays a paragraph, its marks and links read, its indent kept as no-break spaces', async () => {
    const html = '<p>Before.</p><p>&nbsp;&nbsp;&nbsp;&nbsp;Indented with <b>bold</b>.</p>'
    const note = await clip('Indent', html)
    expect(note).toContain(`Before.\n\n${'\u00a0'.repeat(4)}Indented with **bold**.`)
  })
})

describe('a clipped page’s code written with line breaks (decision 375)', () => {
  it('keeps its lines', async () => {
    const note = await clip('Code', '<pre><span>const a = 1<br>const b = 2</span></pre>')
    expect(note).toContain('```\nconst a = 1\nconst b = 2\n```')
  })
})

describe('a clipped page’s task list (decision 381)', () => {
  it('comes in as tasks, the ticked ones done', async () => {
    const html =
      '<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" disabled checked> Plan</li>' +
      '<li class="task-list-item"><input type="checkbox" disabled> Ship</li></ul>'
    const relPath = await clipped('Tasks', html)
    expect(fs.readFileSync(path.join(vault, relPath), 'utf8')).toContain('- [x] Plan\n- [ ] Ship')
    const counts = (): { taskCount: number; doneCount: number } | null =>
      ok(dir, 'eval', `window.stone.notes.get(${JSON.stringify(relPath)})`).value as never
    expect(await until(counts, (found) => found !== null, 15_000)).toMatchObject({ taskCount: 2, doneCount: 1 })
  })
})

describe('a clipped reply that quotes what it answers (decision 383)', () => {
  it('comes in nested, the reply’s words after the inner quote still quoted', async () => {
    const html = '<blockquote><p>Bob wrote:</p><blockquote><p>Done?</p></blockquote><p>Yes.</p></blockquote>'
    expect(await clip('Reply', html)).toContain('> Bob wrote:\n>\n> > Done?\n>\n> Yes.')
  })
})

describe('a clipped page’s title holding a logo (decision 384)', () => {
  it('comes in as one heading', async () => {
    const note = await clip('Readme', '<h1><img src="/logo.png" alt="Logo"> Stone</h1><p>Notes.</p>')
    expect(note).toContain('# ![Logo](https://x.com/logo.png) Stone\n\nNotes.')
  })
})

describe('what a clipped page hides (decision 386)', () => {
  it('stays out of the note', async () => {
    const html =
      '<p>Shown</p><div hidden><div>Cookie notice</div></div><template><p>Row</p></template><p>After</p>'
    const note = await clip('Hidden', html)
    expect(note).toContain('Shown\n\nAfter')
    expect(note).not.toMatch(/Cookie|Row/)
  })
})

describe('a clipped page’s code (decision 387)', () => {
  it('keeps its blank lines and its first line’s indent', async () => {
    const code = '  def a():\n      pass\n\n\n  def b():\n      pass'
    expect(await clip('Code', `<pre>${code}</pre>`)).toContain(`\`\`\`\n${code}\n\`\`\``)
  })
})

describe('a clipped page’s code beside its line numbers (decision 388)', () => {
  it('comes in as the code alone', async () => {
    const html =
      '<table><tr><td class="gutter"><pre>1\n2</pre></td><td class="code"><pre>a()\nb()</pre></td></tr></table>'
    const note = await clip('Numbered', html)
    expect(note).toContain('```\na()\nb()\n```')
    expect(note).not.toContain('1\n2')
  })
})

describe('a clipped README’s code (decision 389)', () => {
  it('keeps the language GitHub names around it', async () => {
    const html = '<div class="highlight highlight-source-python notranslate"><pre>print(1)</pre></div>'
    expect(await clip('Readme code', html)).toContain('```python\nprint(1)\n```')
  })
})

describe('a clipped README’s alert (decision 390)', () => {
  it('comes in as a callout of its kind', async () => {
    const html =
      '<div class="markdown-alert markdown-alert-warning"><p class="markdown-alert-title"><svg><path></path></svg>' +
      'Warning</p><p>Back up first.</p></div>'
    expect(await clip('Alert', html)).toContain('> [!warning]\n> Back up first.')
  })
})

describe('a clipped equation (decision 398)', () => {
  it('comes in as its TeX', async () => {
    const tex = '<annotation encoding="application/x-tex">E=mc^2</annotation>'
    const html =
      '<p>Energy is <span class="katex"><span class="katex-mathml"><math><semantics><mi>E</mi>' +
      `${tex}</semantics></math></span><span class="katex-html" aria-hidden="true">E=mc2</span></span> here.</p>`
    expect(await clip('Energy', html)).toContain('Energy is $E=mc^2$ here.')
  })
})

describe('a clipped list of posts, each a card (decision 399)', () => {
  it('keeps each card’s title and summary apart, each leading to the post', async () => {
    const html = '<a href="https://example.com/post"><h3>Title</h3><p>Summary of it.</p></a>'
    expect(await clip('Posts', html)).toContain(
      '### [Title](https://example.com/post)\n\n[Summary of it.](https://example.com/post)'
    )
  })
})

describe('a clipped link that runs the page’s script (decision 400)', () => {
  it('comes in as its words', async () => {
    const html = '<p>Open the <a href="javascript:void(0)">menu</a> for more.</p>'
    expect(await clip('Menu', html)).toContain('Open the menu for more.')
  })
})

describe('a clipped code block whose language is named in an attribute (decision 401)', () => {
  it('keeps its language, as from Astro’s highlighter', async () => {
    const html = '<pre class="astro-code github-dark" tabindex="0" data-language="python"><code>print(1)</code></pre>'
    expect(await clip('Astro', html)).toContain('```python\nprint(1)\n```')
  })
})

describe('a clipped mark around whole paragraphs (decision 403)', () => {
  it('goes into each, which stay apart', async () => {
    const html = '<em><p>Editor’s note.</p><p>Read on.</p></em><p>The story.</p>'
    expect(await clip('Note', html)).toContain('*Editor’s note.*\n\n*Read on.*\n\nThe story.')
  })
})

describe('a clipped equation drawn by MathJax 2 (decision 404)', () => {
  it('comes in as its TeX', async () => {
    const drawn =
      '<span class="MathJax_CHTML" id="MathJax-Element-1-Frame"><span aria-hidden="true">E=mc2</span>' +
      '<span class="MJX_Assistive_MathML"><math><mi>E</mi></math></span></span>'
    const html = `<p>So ${drawn}<script type="math/tex" id="MathJax-Element-1">E=mc^2</script> holds.</p>`
    expect(await clip('MathJax', html)).toContain('So $E=mc^2$ holds.')
  })
})

describe('a clipped table with a cell spanning columns or rows (decision 411)', () => {
  it('keeps each value under its heading', async () => {
    const rows = [
      '<tr><th>Day</th><th>Jan</th><th>Feb</th></tr>',
      '<tr><td rowspan="2">Mon</td><td colspan="2">Closed</td></tr>',
      '<tr><td>4</td><td>5</td></tr>'
    ]
    expect(await clip('Hours', `<table>${rows.join('')}</table>`)).toContain(
      '| Day | Jan | Feb |\n| --- | --- | --- |\n| Mon | Closed |  |\n|  | 4 | 5 |'
    )
  })
})

describe('a clipped quotation written with <q> (decision 413)', () => {
  it('comes in between its quote marks', async () => {
    const note = await clip('Said', '<p>She said <q>go <q>now</q></q> and left.</p>')
    expect(note).toContain('She said “go ‘now’” and left.')
  })
})

describe('a clipped page wrapped in a form (decision 394)', () => {
  it('comes in', async () => {
    const html = '<form id="aspnetForm"><h1>Council tax</h1><p>Pay by the 1st.</p></form>'
    expect(await clip('Council', html)).toContain('# Council tax\n\nPay by the 1st.')
  })
})

describe('a clipped page’s film (decision 374)', () => {
  it('comes in as its address, without the words for a browser that cannot play it', async () => {
    const note = await clip('Films', '<p>Watch:</p><video src="/clip.mp4">Your browser cannot play this.</video>')
    expect(note).toContain('Watch:\n\nhttps://x.com/clip.mp4')
    expect(note).not.toContain('cannot play')
  })
})
