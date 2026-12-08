/**
 * A long note (PROGRESS.md decision 128). Every keystroke read the whole note
 * several times over; the passes now read only the lines on screen, from an
 * index of the note's lines kept up as it is edited. Each scenario puts the
 * view far below what decides how its lines look, changes that from the top
 * of the note, and checks the lines on screen follow.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

/** Paragraphs of ten lines, every hundredth line with a footnote. */
const FILLER = (from: number, count: number): string[] =>
  Array.from({ length: count }, (_, i) =>
    i % 100 === 99 ? `Filler ${from + i} with a note ^[aside ${from + i}].` : i % 10 === 4 ? '' : `Filler ${from + i}.`
  )

const LINES = [
  '# Long',
  '',
  'Opening ^[one] and ^[two].',
  '',
  ...FILLER(0, 600),
  '## Lists',
  '',
  '- parent item',
  ...Array.from({ length: 400 }, (_, i) => `  - child ${i}`),
  '',
  '## Callouts',
  '',
  '> [!tip] A long aside',
  ...Array.from({ length: 400 }, (_, i) => `> aside line ${i}`),
  '',
  '## The rest',
  '',
  ...FILLER(1000, 3500),
  'The last line, with ^[the last note].',
  ''
]
const NOTE = LINES.join('\n')
const lineOf = (text: string): number => LINES.indexOf(text) + 1
const LAST = lineOf('The last line, with ^[the last note].')
const FOOTNOTES = (NOTE.match(/(?<![\\\w])\^\[/g) ?? []).length

beforeAll(() => {
  writeVault(vault, { 'Long.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const content = (): string => ok(dir, 'doc').content as string
const PANE = '.panes__pane[data-active="true"]'

/** Opens the note with the caret on `line`, which brings that line into view. */
async function showLine(line: number): Promise<void> {
  ok(dir, 'call', 'openNote', '"Long.md"', JSON.stringify({ keep: true, line }))
  await until(() => evalIn<number>(`document.querySelector('${PANE} .cm-content')?.querySelectorAll('.cm-line').length ?? 0`), (n) => n > 0)
}

/** Types `text` at the end of line `line` of what is open, as a person would. */
async function typeAtEndOf(line: number, text: string): Promise<void> {
  const lines = content().split('\n')
  const at = lines.slice(0, line).join('\n').length
  ok(dir, 'select', String(at))
  ok(dir, 'type', text)
  const expected = [...lines.slice(0, line - 1), lines[line - 1] + text, ...lines.slice(line)].join('\n')
  await until(content, (now) => now === expected)
}

/** Removes `count` characters before the end of line `line`. */
function eraseAtEndOf(line: number, count: number): void {
  const lines = content().split('\n')
  ok(dir, 'select', String(lines.slice(0, line).join('\n').length))
  ok(dir, 'press', 'Backspace', '--repeat', String(count))
}

/** The rendered lines whose text matches `pattern`, with their classes and style. */
const shown = (pattern: string): Array<{ text: string; classes: string; style: string }> =>
  evalIn(`[...document.querySelectorAll('${PANE} .cm-line')]
    .filter((line) => new RegExp(${JSON.stringify(pattern)}).test(line.textContent))
    .map((line) => ({ text: line.textContent, classes: line.className, style: line.getAttribute('style') ?? '' }))`)

describe('a very long note', () => {
  it('numbers a footnote near the end by all the footnotes above it, and renumbers it when one is added at the top', async () => {
    await showLine(LAST - 3)
    const lastNumber = (): string => evalIn(`[...document.querySelectorAll('${PANE} .tok-footnote--inline')].at(-1)?.textContent ?? ''`)
    await until(lastNumber, (n) => n === String(FOOTNOTES))

    await typeAtEndOf(lineOf('Opening ^[one] and ^[two].'), ' A third ^[three].')
    await showLine(LAST - 3)
    await until(lastNumber, (n) => n === String(FOOTNOTES + 1))
    eraseAtEndOf(lineOf('Opening ^[one] and ^[two].'), ' A third ^[three].'.length)
    await showLine(LAST - 3)
    await until(lastNumber, (n) => n === String(FOOTNOTES))
  }, 60_000)

  it('lays out a list item by its parent far above the lines on screen', async () => {
    await showLine(lineOf('  - child 300'))
    const children = await until(() => shown('child 29\\d$'), (lines) => lines.length >= 5)
    for (const child of children) {
      expect(child.classes).toContain('tok-line-list')
      expect(child.style).toContain('--list-depth: 1')
    }
  }, 30_000)

  it('tints the lines of a callout whose opener is far above them', async () => {
    await showLine(lineOf('> aside line 300'))
    const aside = await until(() => shown('aside line 29\\d$'), (lines) => lines.length >= 5)
    for (const line of aside) {
      expect(line.classes).toContain('tok-line-callout')
      expect(line.classes).toContain('tok-callout-tip')
      expect(line.classes).not.toContain('tok-line-quote')
    }
  }, 30_000)

  it('dims the lines on screen while a %% far above is left open, and stops once it is gone', async () => {
    const near = (): Array<{ classes: string }> => shown('^Filler 44[0-9][0-9]\\.$')
    await showLine(LAST - 40)
    await until(near, (lines) => lines.length >= 5 && lines.every((line) => !line.classes.includes('tok-line-comment')))

    await typeAtEndOf(2, '\n%%')
    await showLine(LAST - 40)
    await until(near, (lines) => lines.length >= 5 && lines.every((line) => line.classes.includes('tok-line-comment')))

    eraseAtEndOf(3, 3)
    await showLine(LAST - 40)
    await until(near, (lines) => lines.length >= 5 && lines.every((line) => !line.classes.includes('tok-line-comment')))
    expect(content()).toBe(NOTE)
  }, 60_000)

  it('draws the lines on screen as code, with no drag handles, while a fence far above is left open', async () => {
    const near = (): Array<{ classes: string }> => shown('^Filler 44[0-9][0-9]\\.$')
    const handles = (): number => evalIn(`document.querySelectorAll('${PANE} .cm-handle').length`)
    await showLine(LAST - 40)
    await until(handles, (n) => n > 0)

    await typeAtEndOf(2, '\n```')
    await showLine(LAST - 40)
    await until(near, (lines) => lines.length >= 5 && lines.every((line) => line.classes.includes('tok-line-code')))
    expect(handles()).toBe(0)

    eraseAtEndOf(3, 4)
    await showLine(LAST - 40)
    await until(near, (lines) => lines.length >= 5 && lines.every((line) => !line.classes.includes('tok-line-code')))
    await until(handles, (n) => n > 0)
    expect(content()).toBe(NOTE)
  }, 60_000)

  it('pins the headings above a line far down the note', async () => {
    await showLine(LAST - 40)
    ok(dir, 'eval', `(() => { const scroller = document.querySelector('${PANE} .note__scroll'); scroller.scrollTop -= 200; return true })()`)
    const sticky = (): string[] => evalIn(`[...document.querySelectorAll('${PANE} .sticky-scroll__row')].map((row) => row.innerText)`)
    await until(sticky, (rows) => rows.join('|') === 'Long|The rest')
  }, 30_000)
})
