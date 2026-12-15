/**
 * A key typed in a 60,000-line note reaches the screen about as soon as in a short one (PROGRESS.md decision 656, the
 * fourth audit's long-sessions 11). It took 210 ms: the status bar counted the whole note's words on every key, shown
 * or hidden; the marks beside the scrollbar found every heading again; the twisty of the note's first heading read the
 * note to its end; and the brackets' rules, asked for whatever rule a key wanted, parsed up to the caret.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

/** Sections of 200 lines with no blank line between, as the audit's `Huge-60k.md`. */
function sections(lines: number): string {
  const out: string[] = ['# Huge', '']
  for (let i = 0; i < lines; i++) {
    if (i % 200 === 0) out.push(`## Section ${i / 200}`, '')
    out.push(`Line ${i}: cedar quartz ember tundra velvet harbor anchor prism. [[Note ${i % 50}]]`)
  }
  return `${out.join('\n')}\n`
}

beforeAll(() => {
  writeVault(vault, { 'Huge.md': sections(60_000), 'Short.md': sections(200) })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ statusBar: true }))
}, 180_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const VIEW = `document.querySelector('.note[data-focused="true"] .cm-content').cmTile.view`

async function show(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (open) => open === relPath)
}

/** The middle of eight keys' times from the key to the frame after it is drawn, typed 120 ms apart at a line's end. */
async function keyToPaint(relPath: string, line: number | 'last'): Promise<number> {
  await show(relPath)
  const times = evalIn<number[]>(`(async () => {
    const view = ${VIEW}
    const settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const line = view.state.doc.line(${line === 'last' ? 'view.state.doc.lines' : line})
    view.dispatch({ selection: { anchor: line.to }, scrollIntoView: true })
    await new Promise((r) => setTimeout(r, 2500))
    const times = []
    for (let i = 0; i < 8; i++) {
      const at = view.state.selection.main.head
      const t0 = performance.now()
      view.dispatch({ changes: { from: at, insert: 'x' }, selection: { anchor: at + 1 }, userEvent: 'input.type' })
      await settle()
      times.push(performance.now() - t0)
      await new Promise((r) => setTimeout(r, 120))
    }
    return times.sort((a, b) => a - b)
  })()`)
  return (times[3] + times[4]) / 2
}

describe('a key in a 60,000-line note (decision 656)', () => {
  let short = 0

  it('reaches the screen near the top about as soon as in a 200-line note', async () => {
    short = await keyToPaint('Short.md', 30)
    const huge = await keyToPaint('Huge.md', 30)
    expect(huge).toBeLessThan(short + 40)
  })

  it('reaches the screen at the end about as soon as in a 200-line note', async () => {
    expect(await keyToPaint('Huge.md', 'last')).toBeLessThan(short + 40)
  })

  it('still counts the words typed into it in the status bar', async () => {
    const words = (): string =>
      evalIn(`[...document.querySelectorAll('.status-bar__item')].map((el) => el.textContent)
        .find((text) => /words?$/.test(text)) ?? ''`)
    await until(words, (text) => text !== '')
    // The keys typed above are counted once typing pauses.
    await new Promise((done) => setTimeout(done, 1000))
    const before = Number(words().replace(/\D/g, ''))
    evalIn(`(() => {
      const view = ${VIEW}
      view.dispatch({ changes: { from: view.state.doc.length, insert: ' three more words' }, userEvent: 'input.type' })
      return true
    })()`)
    await until(words, (text) => Number(text.replace(/\D/g, '')) === before + 3, 10_000)
  })

  // In the short note, as the long one's 301 headings lie closer on the track than two marks are drawn apart.
  it('marks a heading typed into a note beside the scrollbar, and moves the marks under it', async () => {
    await show('Short.md')
    const headingLines = (): string[] =>
      evalIn(`[...document.querySelectorAll('.note[data-focused="true"] .overview__mark[data-kind="heading"]')]
        .map((mark) => mark.dataset.line)`)
    await until(headingLines, (lines) => lines.join() === '1,3')
    evalIn(`(() => {
      const view = ${VIEW}
      view.dispatch({ changes: { from: 0, insert: 'Above\\n\\n' }, userEvent: 'input.type' })
      const at = view.state.doc.line(150).from
      view.dispatch({ changes: { from: at, insert: '## Typed heading\\n\\n' }, userEvent: 'input.type' })
      return true
    })()`)
    await until(headingLines, (lines) => lines.join() === '3,5,150', 10_000)
  })
})
