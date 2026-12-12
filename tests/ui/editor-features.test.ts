/**
 * Batch A of the VS Code features (PROGRESS.md): the status bar, heading
 * search, editor commands in the palette, folding everything, sticky scroll,
 * your own snippets and the marks along the scrollbar, driven in the real app.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  relPath: string
  content: string
  selection: { from: number; to: number; line: number } | null
}

const addNotes = (files: Record<string, string>): Promise<void> => addNotesTo(dir, vault, files)
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const doc = (): Doc => ok(dir, 'doc') as Doc
const press = (...chords: string[]): void => {
  for (const chord of chords) ok(dir, 'press', chord)
}
const caretLine = (): number | undefined => doc().selection?.line
const statusText = (): string => evalIn("document.querySelector('.status-bar')?.innerText ?? ''")
const shownText = (): string => evalIn("document.querySelector('.note[data-focused=\"true\"] .cm-content').innerText")

async function open(relPath: string, files: Record<string, string> = {}): Promise<void> {
  if (Object.keys(files).length) await addNotes(files)
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"keep":true}')
  await until(() => doc(), (d) => d.relPath === relPath && d.content !== null)
  await until(() => evalIn<boolean>("Boolean(document.querySelector('.cm-content .cm-line'))"), (shown) => shown)
}

function caretTo(text: string): void {
  ok(dir, 'click', `css=.note[data-focused="true"] .cm-content >> has=${text}`)
}

/** Select whole lines with the keyboard: from the start of the line holding `text`, `count` lines down. */
function selectLines(text: string, count: number): void {
  caretTo(text)
  press('Home')
  for (let i = 1; i < count; i++) press('Shift+ArrowDown')
  press('Shift+End')
}

describe('1. the status bar', () => {
  it('shows where the cursor is, how long the note is, and follows the cursor', async () => {
    await open('Status/Count.md', { 'Status/Count.md': 'one two three\nfour five\n' })
    caretTo('four five')
    await until(statusText, (text) => /Ln 2, Col \d+/.test(text) && text.includes('5 words') && !text.includes('min read'))
    ok(dir, 'type', ' six')
    await until(statusText, (text) => text.includes('6 words'))
  })

  it('counts one word as one word under the title too (decision 173)', async () => {
    await open('Status/One.md', { 'Status/One.md': 'Hello\n' })
    const subline = (): string => evalIn("document.querySelector('.note[data-focused=\"true\"] .note__subline')?.innerText ?? ''")
    await until(subline, (text) => /\b1 word/.test(text), 10_000)
    expect(subline()).not.toContain('1 words')
    await open('Status/Count.md')
  })

  it('says how much is selected', async () => {
    selectLines('one', 1)
    await until(statusText, (text) => text.includes('(13 selected)'))
  })

  it('says Vim when Vim mode is on', async () => {
    ok(dir, 'call', 'updateSettings', '{"vimMode": true}')
    await until(statusText, (text) => text.includes('Vim'))
    ok(dir, 'call', 'updateSettings', '{"vimMode": false}')
    await until(statusText, (text) => !text.includes('Vim'))
  })

  it('stays, with the bell and the problems, when no note is in front, and gives the line in a code file (decision 164)', async () => {
    fs.writeFileSync(path.join(vault, 'tool.py'), 'x = 1\ny = 2\n')
    ok(dir, 'run', 'close-all-tabs')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.status-bar [aria-label=\"Notifications\"]'))"), (shown) => shown)
    expect(statusText()).not.toMatch(/words|Ln /)
    ok(dir, 'call', 'openDocument', JSON.stringify(path.join(vault, 'tool.py')))
    await until(() => evalIn<string>("document.querySelector('.text-file .cm-content')?.innerText ?? ''"), (text) => text.includes('y = 2'))
    ok(dir, 'click', 'css=.text-file .cm-line:nth-child(2)')
    ok(dir, 'press', 'End')
    await until(statusText, (text) => text.includes('Ln 2, Col 6'))
    expect(statusText()).not.toMatch(/words/)
  })

  it('can be hidden and shown again from the palette', async () => {
    ok(dir, 'run', 'toggle-status-bar')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.status-bar'))"), (shown) => !shown)
    ok(dir, 'run', 'toggle-status-bar')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.status-bar'))"), (shown) => shown)
  })
})

describe('2. heading search', () => {
  const rows = (): string[] =>
    evalIn("[...document.querySelectorAll('.palette__row .palette__label')].map((r) => [...r.childNodes].filter((n) => !n.classList?.contains('palette__sub')).map((n) => n.textContent).join(''))")
  const quickOpenValue = (): string | null => evalIn("document.querySelector('[aria-label=\"Go to file\"] input')?.value ?? null")

  it('⌘⇧O opens quick open on the note’s headings', async () => {
    await open('Heads/Guide.md', { 'Heads/Guide.md': '# Guide\n\nintro\n\n## Install\n\nsteps\n\n## Usage\n\nend\n', 'Heads/Server.md': '# Server\n\n## Install the server\n\nbody\n' })
    caretTo('intro')
    press('Mod+Shift+o')
    await until(quickOpenValue, (value) => value === '@')
    await until(rows, (list) => list.join() === 'Guide,Install,Usage')
    ok(dir, 'type', 'usa')
    press('Enter')
    await until(caretLine, (line) => line === 9)
  })

  it('⌘T finds headings in every note and opens the one picked at its line', async () => {
    press('Mod+t')
    await until(quickOpenValue, (value) => value === '#')
    ok(dir, 'type', 'install serv')
    await until(rows, (list) => list[0] === 'Install the server')
    press('Enter')
    await until(() => doc(), (d) => d.relPath === 'Heads/Server.md' && d.selection?.line === 3)
  })

  it('moves the side panel to ⌥⌘B', async () => {
    const open = (): boolean => ok(dir, 'state', 'panelOpen').panelOpen as boolean
    const before = open()
    press('Mod+Alt+b')
    await until(open, (now) => now === !before)
    press('Mod+Alt+b')
    await until(open, (now) => now === before)
  })
})

describe('3. editor commands in the palette', () => {
  it('sorts the selected lines', async () => {
    await open('Cmd/Lines.md', { 'Cmd/Lines.md': 'pear\nApple\nitem 10\nitem 2\nend\n' })
    selectLines('pear', 4)
    ok(dir, 'run', 'sort-lines')
    await until(() => doc().content, (text) => text === 'Apple\nitem 2\nitem 10\npear\nend\n')
  })

  it('joins the selected lines', async () => {
    selectLines('Apple', 3)
    ok(dir, 'run', 'join-lines')
    await until(() => doc().content, (text) => text === 'Apple item 2 item 10\npear\nend\n')
  })

  it('joins the line with the next when nothing is selected', async () => {
    caretTo('pear')
    ok(dir, 'run', 'join-lines')
    await until(() => doc().content, (text) => text === 'Apple item 2 item 10\npear end\n')
  })

  it('changes the case of the selection, or of the word at the cursor', async () => {
    selectLines('Apple', 1)
    ok(dir, 'run', 'upper-case')
    await until(() => doc().content, (text) => text.startsWith('APPLE ITEM 2 ITEM 10\n'))
    ok(dir, 'run', 'title-case')
    await until(() => doc().content, (text) => text.startsWith('Apple Item 2 Item 10\n'))
    caretTo('pear end')
    ok(dir, 'run', 'lower-case')
    ok(dir, 'run', 'upper-case')
    await until(() => doc().content, (text) => text.endsWith('\nPEAR end\n') || text.endsWith('\npear END\n'))
  })

  it('duplicates and deletes a line, and they are listed in the palette', async () => {
    caretTo('Apple Item')
    ok(dir, 'run', 'duplicate-line')
    await until(() => doc().content, (text) => text.startsWith('Apple Item 2 Item 10\nApple Item 2 Item 10\n'))
    ok(dir, 'run', 'delete-line')
    await until(() => doc().content, (text) => text.split('Apple Item').length === 2)
    const ids = (ok(dir, 'commands').commands as { id: string }[]).map((c) => c.id)
    for (const id of ['toggle-comment', 'move-line-up', 'move-line-down', 'duplicate-line', 'delete-line', 'sort-lines', 'join-lines', 'upper-case', 'lower-case', 'title-case']) {
      expect(ids).toContain(id)
    }
  })

  it('comments out the line', async () => {
    caretTo('Apple Item')
    ok(dir, 'run', 'toggle-comment')
    await until(() => doc().content, (text) => text.startsWith('<!-- Apple Item 2 Item 10 -->\n'))
    ok(dir, 'run', 'toggle-comment')
    await until(() => doc().content, (text) => text.startsWith('Apple Item 2 Item 10\n'))
  })
})

describe('4. folding everything', () => {
  const note = '# One\n\nfirst body\n\n- item\n  - child line\n\n```py\nprint(1)\nprint(2)\n```\n\n# Two\n\nsecond body\n'

  it('folds every section, list and code block, and unfolds them all', async () => {
    await open('Fold/All.md', { 'Fold/All.md': note })
    caretTo('second body')
    ok(dir, 'run', 'fold-all')
    await until(shownText, (text) => !text.includes('first body') && !text.includes('second body'))
    ok(dir, 'run', 'unfold-all')
    await until(shownText, (text) => text.includes('first body') && text.includes('child line') && text.includes('print(2)'))
  })

  it('folds a code block from the twisty on its first line', async () => {
    ok(dir, 'hover', 'css=.note[data-focused="true"] .cm-line:has(.cm-codehead)')
    await until(() => evalIn<string>("getComputedStyle(document.querySelector('.note[data-focused=\"true\"] .cm-line:has(.cm-codehead) .cm-fold')).opacity"), (o) => o === '1')
    ok(dir, 'click', 'css=.note[data-focused="true"] .cm-line:has(.cm-codehead) .cm-fold')
    await until(shownText, (text) => !text.includes('print(2)'))
    ok(dir, 'click', 'css=.note[data-focused="true"] .cm-collapsed')
    await until(shownText, (text) => text.includes('print(2)'))
  })

  it('leaves the headings under a hidden title in sight, rather than folding the whole note into one line (decision 204)', async () => {
    await open('Fold/Guide.md', { 'Fold/Guide.md': '# Guide\n\nintro\n\n## Setup\n\nsetup body\n\n## Usage\n\nusage body\n' })
    caretTo('usage body')
    ok(dir, 'run', 'fold-all')
    await until(shownText, (text) => !text.includes('setup body') && !text.includes('usage body'))
    expect(shownText()).toMatch(/Setup[\s\S]*Usage/)
    ok(dir, 'run', 'unfold-all')
  })
})

describe('5. sticky scroll', () => {
  const body = Array.from({ length: 80 }, (_, i) => `line ${i + 1} of the section.`).join('\n\n')
  const sticky = (): string[] => evalIn("[...document.querySelectorAll('.sticky-scroll__row')].map((r) => r.innerText)")

  it('pins the headings above the top line while scrolling, and a click goes to one', async () => {
    await open('Sticky/Long.md', { 'Sticky/Long.md': `# Guide\n\nintro\n\n## Setup\n\n${body}\n` })
    expect(sticky()).toEqual([])
    ok(dir, 'eval', "document.querySelector('.note[data-focused=\"true\"] .note__scroll').scrollTop = 1500")
    await until(sticky, (rows) => rows.join('|') === 'Guide|Setup')
    ok(dir, 'click', 'css=.sticky-scroll__row:last-child')
    await until(() => evalIn<number>("document.querySelector('.note[data-focused=\"true\"] .note__scroll').scrollTop"), (top) => top < 1500)
    await until(caretLine, (line) => line === 5)
  })
})

describe('6. your own snippets', () => {
  it('offers a snippet for its prefix and fills its places with Tab', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ snippets: [{ prefix: 'sig', body: 'Best, ${1:name} at $2.$0', description: 'Sign off' }] }))
    await open('Snip/Note.md', { 'Snip/Note.md': 'Hello\n' })
    caretTo('Hello')
    press('End', 'Enter')
    ok(dir, 'type', 'sig')
    await until(() => evalIn<string>("document.querySelector('.cm-tooltip-autocomplete')?.innerText ?? ''"), (text) => text.includes('sig'))
    press('Enter')
    await until(() => doc().content, (text) => text === 'Hello\nBest, name at .\n')
    ok(dir, 'type', 'Ruth')
    press('Tab')
    ok(dir, 'type', 'noon')
    press('Tab')
    ok(dir, 'type', '!')
    await until(() => doc().content, (text) => text === 'Hello\nBest, Ruth at noon.!\n')
  })

  it('are edited in Settings, which says what is wrong with one', async () => {
    ok(dir, 'call', 'setSettingsOpen', 'true')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('[aria-label=\"Snippet prefix\"]'))"), (shown) => shown)
    ok(dir, 'click', 'text=Add a text snippet')
    await until(() => evalIn<string>("document.querySelector('.snippets')?.innerText ?? ''"), (text) => text.includes('Give it a prefix.'))
    ok(dir, 'call', 'setSettingsOpen', 'false')
  })
})

describe('7. marks along the scrollbar', () => {
  const marks = (kind: string): number => evalIn(`document.querySelectorAll('.note[data-focused="true"] .overview__mark[data-kind="${kind}"]').length`)

  it('marks each heading and the cursor, and a click on a mark goes there', async () => {
    const body = Array.from({ length: 60 }, (_, i) => `para ${i + 1}.`).join('\n\n')
    await open('Over/Long.md', { 'Over/Long.md': `# First\n\n${body}\n\n## Second\n\n${body}\n\n## Third\n\nend\n` })
    await until(() => marks('heading'), (n) => n === 3)
    expect(marks('caret')).toBe(1)
    ok(dir, 'click', 'css=.note[data-focused="true"] .overview__mark[data-kind="heading"][data-line="245"]')
    await until(caretLine, (line) => line === 245)
  })
})

describe('8. opening a note at a line inside a code block', () => {
  // The editor already holds a note with a code block; the next note starts
  // with a fence, so its first state has the caret inside a block.
  for (const lang of ['bash', 'python']) {
    it(`shows the next ${lang} note with the caret in its block, after one with a block was open`, async () => {
      const first = `Open/Before ${lang}.md`
      const next = `Open/Next ${lang}.md`
      await addNotes({ [first]: `\`\`\`${lang}\necho a\n\`\`\`\n`, [next]: `\`\`\`${lang}\necho $((1 + 1))\n\`\`\`\n` })
      await open(first)
      ok(dir, 'logs', '--clear')
      ok(dir, 'call', 'openNote', JSON.stringify(next), JSON.stringify({ keep: true, line: 1 }))
      await until(() => doc().relPath, (rel) => rel === next)
      await new Promise((r) => setTimeout(r, 500))
      expect(JSON.stringify(ok(dir, 'logs').logs)).not.toContain('Cyclic dependency')
      expect(evalIn<number>("document.querySelectorAll('.note[data-focused=\"true\"] .cm-line').length")).toBeGreaterThan(0)
      expect(caretLine()).toBe(2)
    })
  }
})
