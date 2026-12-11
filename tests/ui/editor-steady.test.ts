/**
 * Text that stays put under the mouse and the caret, and code that wraps as
 * code (PROGRESS.md decision 123). A click on a formatted line revealed its
 * markup at once, so the second click of a double-click landed on other text;
 * arrowing onto a code block's opening fence swapped its header for the raw
 * line and moved the block; a heading's `#` pushed its words sideways; and a
 * wrapped line of code went back to column 0, with no way to turn wrapping off.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const LIVE = '# Live\n\nFirst plain line.\n\nSome **bold words here** and *italic* text.\n\n## A heading to click\n\nLast plain line.\n'
const CODE = '# Code\n\nSome prose before.\n\n```python\ndef greet(name):\n    return f"hello {name}"\n```\n\nAfter.\n'
const LONG = `    return { ${Array.from({ length: 14 }, (_, i) => `field${i}: ${i}`).join(', ')} }`
const CONFLICT = '# Conflict\n\nBefore.\n\n<<<<<<< HEAD\nOur line.\n=======\nTheir line.\n>>>>>>> origin/main\n\nAfter.\n'
const WRAP = `# Wrap\n\n\`\`\`js\nfunction config() {\n${LONG}\n}\n\`\`\`\n`

beforeAll(() => {
  writeVault(vault, { 'Live.md': LIVE, 'Code.md': CODE, 'Wrap.md': WRAP, 'Conflict.md': CONFLICT })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  content: string
  selection: { from: number; to: number; line: number }
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const doc = (): Doc => ok(dir, 'doc') as Doc
const selected = (): string => {
  const { content, selection } = doc()
  return content.slice(selection.from, selection.to)
}
const lineText = (has: string): string =>
  evalIn(`[...document.querySelectorAll('.cm-content .cm-line')].find((l) => l.textContent.includes(${JSON.stringify(has)}))?.textContent ?? ''`)

/** Where a run of words is drawn: its first character's box, in window coordinates. */
const wordBox = (words: string): { left: number; top: number; width: number; height: number } =>
  evalIn(`(() => {
    const walker = document.createTreeWalker(document.querySelector('.cm-content'), NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent.indexOf(${JSON.stringify(words)})
      if (at === -1) continue
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + ${words.length})
      const box = range.getBoundingClientRect()
      return { left: Math.round(box.left), top: Math.round(box.top), width: Math.round(box.width), height: Math.round(box.height) }
    }
    return null
  })()`)

async function openNote(relPath: string, has: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"keep":true}')
  await until(() => lineText(has), (text) => text.length > 0, 10_000)
}

describe('1. a click on a formatted line', () => {
  it('selects the word double-clicked, though the line shows its markup once clicked', async () => {
    await openNote('Live.md', 'First plain line')
    ok(dir, 'click', 'has=First plain line')
    await until(() => lineText('italic'), (text) => !text.includes('**'))
    const word = wordBox('italic')
    ok(dir, 'click', `${word.left + Math.round(word.width / 2)},${word.top + Math.round(word.height / 2)}`, '--double')
    expect(selected()).toBe('italic')
    await until(() => lineText('italic'), (text) => text.includes('**bold words here**'))
  })

  it('keeps a heading’s words where they were when the caret goes onto it', async () => {
    ok(dir, 'click', 'has=Last plain line')
    await until(() => lineText('A heading to click'), (text) => !text.includes('#'))
    const before = wordBox('A heading')
    ok(dir, 'click', `${before.left + before.width + 4},${before.top + Math.round(before.height / 2)}`)
    await until(() => lineText('A heading to click'), (text) => text.includes('## A heading'))
    expect(Math.abs(wordBox('A heading').left - before.left)).toBeLessThanOrEqual(1)
  })
})

describe('2. a code block’s opening fence', () => {
  const lineTops = (): number[] =>
    evalIn("[...document.querySelectorAll('.cm-line.tok-line-code')].map((line) => Math.round(line.getBoundingClientRect().top))")

  it('keeps the block where it is when the caret reaches the fence, and keeps the caret’s column', async () => {
    await openNote('Code.md', 'Some prose before')
    ok(dir, 'click', 'has=Some prose before')
    const content = doc().content
    const greet = content.indexOf('def greet') + 'def gr'.length
    ok(dir, 'select', String(greet))
    await until(() => doc().selection.from, (from) => from === greet)
    const before = lineTops()
    ok(dir, 'press', 'ArrowUp')
    const fence = content.indexOf('```python')
    await until(() => doc().selection.from, (from) => from !== greet)
    expect(doc().selection.from).toBe(fence + 'def gr'.length)
    await until(() => evalIn<boolean>("document.querySelector('.cm-codehead') === null"), Boolean)
    expect(lineTops().slice(1)).toEqual(before.slice(1))
  })
})

describe('3. a long line of code', () => {
  /** The left edge of the first character, and of the first character on the line's second row on screen. */
  const rows = (): { first: number; second: number | null; height: number } =>
    evalIn(`(() => {
      const line = [...document.querySelectorAll('.cm-content .cm-line')].find((l) => l.textContent.includes('field0'))
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      let first = null, top = null, second = null
      for (let node = walker.nextNode(); node && second === null; node = walker.nextNode()) {
        for (let i = 0; i < node.textContent.length; i++) {
          if (first === null && /\\s/.test(node.textContent[i])) continue
          const range = document.createRange()
          range.setStart(node, i)
          range.setEnd(node, i + 1)
          const box = range.getBoundingClientRect()
          if (box.width === 0) continue
          if (first === null) { first = box.left; top = box.top; continue }
          if (box.top > top + 4) { second = box.left; break }
        }
      }
      return { first: Math.round(first), second: second === null ? null : Math.round(second), height: Math.round(line.getBoundingClientRect().height) }
    })()`)

  it('continues on the next row at its own indent, not at the start of the line', async () => {
    await openNote('Wrap.md', 'field0')
    const shown = rows()
    expect(shown.second).not.toBeNull()
    expect(Math.abs((shown.second as number) - shown.first)).toBeLessThanOrEqual(2)
  })

  /** How far the caret is past the right edge of the page it scrolls in; 0 or less when it can be seen. */
  const caretPastEdge = (): number =>
    evalIn(`(() => {
      const page = document.querySelector('.note__scroll').getBoundingClientRect()
      const caret = document.querySelector('.cm-cursorLayer .cm-cursor').getBoundingClientRect()
      return Math.round(caret.right - page.right)
    })()`)

  it('stops wrapping with Alt+Z, as in VS Code, and wraps again with another', async () => {
    ok(dir, 'click', 'has=function config')
    const wrapped = rows().height
    ok(dir, 'press', 'Alt+Z')
    await until(() => rows().second, (second) => second === null)
    expect(rows().height).toBeLessThan(wrapped)
    expect(ok(dir, 'state', 'settings').settings.wordWrap).toBe(false)
    ok(dir, 'press', 'ArrowDown')
    ok(dir, 'press', 'End')
    await until(caretPastEdge, (past) => past <= 0)
    ok(dir, 'press', 'Alt+Z')
    await until(() => rows().second, (second) => second !== null)
    expect(ok(dir, 'state', 'settings').settings.wordWrap).toBe(true)
  })
})

describe('4. a note with a Git conflict (decision 172)', () => {
  it('shows each line Git wrote as written, marked, and neither a quote nor a highlight', async () => {
    await openNote('Conflict.md', 'Their line')
    const lines = evalIn<{ text: string; conflict: boolean; quote: boolean }[]>(
      "[...document.querySelectorAll('.cm-content .cm-line')].map((l) => ({ text: l.textContent, conflict: l.classList.contains('tok-line-conflict'), quote: l.classList.contains('tok-line-quote') }))"
    )
    // The first line of a block carries its drag handle.
    const marked = lines.filter((line) => line.conflict).map((line) => line.text.replace('⠿', ''))
    expect(marked).toEqual(['<<<<<<< HEAD', '=======', '>>>>>>> origin/main'])
    expect(lines.some((line) => line.quote)).toBe(false)
    expect(evalIn<number>("document.querySelectorAll('.cm-content .tok-highlight').length")).toBe(0)
  })
})
