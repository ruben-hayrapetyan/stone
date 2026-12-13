/**
 * A setext heading, words underlined with `===` or `---`, is read and drawn as a heading (PROGRESS.md decision 490,
 * the user's answer; 294 had taken 290's reading out because the editor showed a paragraph and a rule). The editor
 * draws it once its underline is finished, when the caret has left that line, so a `-` typed under a paragraph does
 * not flicker the paragraph to heading size.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Readme.md': '# Guide\n\n```toc\n```\n\nIntro\n=====\n\nWords\n---\n\n## Real part\n\nEnd.\n',
    'Links.md': '# Links\n\nSee [[Readme#Words]].\n',
    'Draft.md': '# Draft\n\nTitle words\n\nEnd.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  relPath: string
  content: string
  selection: { line: number } | null
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const outline = (): string[] => evalIn("[...document.querySelectorAll('.outline__row')].map((r) => r.innerText)")
const contents = (): string[] => evalIn("[...document.querySelectorAll('.cm-toc__link')].map((r) => r.textContent)")
const LINES = `[...document.querySelectorAll('.note[data-focused="true"] .cm-content .cm-line')]`
/** A line's text without its drag handle and fold twisty. */
const TEXT = `(line) => line.textContent.replace(/^[⠿▾▸]+/, '')`
const texts = (): string[] => evalIn(`${LINES}.map(${TEXT})`)
const rules = (): number => evalIn(`document.querySelectorAll('.note[data-focused="true"] .cm-content .tok-hr').length`)
/** How a line is drawn: 1 or 2 for a heading of that level, 0 for none. */
const drawnAs = (text: string): number =>
  evalIn(`(() => {
    const line = ${LINES}.find((each) => (${TEXT})(each) === ${JSON.stringify(text)})
    if (!line || !line.classList.contains('tok-line-heading')) return 0
    return line.querySelector('.tok-h1') ? 1 : line.querySelector('.tok-h2') ? 2 : 0
  })()`)

async function open(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(() => ok(dir, 'doc') as Doc, (doc) => doc.relPath === relPath && doc.content !== null)
}

describe('a setext heading (decision 490)', () => {
  it('is listed in the Outline and in a contents block', async () => {
    await open('Readme.md')
    ok(dir, 'run', 'outline')
    ok(dir, 'run', 'focus-tree')
    expect(await until(contents, (found) => found.length > 1, 8000)).toEqual(['Words', 'Real part'])
    expect(await until(outline, (found) => found.length > 2, 8000)).toEqual(['Guide', 'Intro', 'Words', 'Real part'])
  })

  it('is drawn as a heading, its underline hidden and no rule drawn', async () => {
    expect(await until(() => [drawnAs('Intro'), drawnAs('Words')], (levels) => levels[0] > 0, 5000)).toEqual([1, 2])
    expect(texts()).not.toContain('=====')
    expect(texts()).not.toContain('---')
    expect(rules()).toBe(0)
  })

  it('is where a link to it leads', async () => {
    await open('Links.md')
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'click', 'css=.note[data-focused="true"] [data-wikilink="Readme#Words"]')
    const doc = await until(
      () => ok(dir, 'doc') as Doc,
      (shown) => shown.relPath === 'Readme.md' && shown.selection !== null
    )
    expect(doc.content.split('\n')[doc.selection!.line - 1]).toBe('Words')
  })

  it('is drawn only once its underline is finished, so typing one does not flicker', async () => {
    await open('Draft.md')
    const content = (ok(dir, 'doc') as Doc).content
    ok(dir, 'select', String(content.indexOf('Title words') + 'Title words'.length))
    ok(dir, 'press', 'Enter')
    // One `-` at a time: stone-ctl reads `--` as the end of its options.
    for (let typed = 0; typed < 3; typed++) {
      ok(dir, 'type', '-')
      expect(drawnAs('Title words')).toBe(0)
    }
    ok(dir, 'press', 'ArrowDown')
    expect(await until(() => drawnAs('Title words'), (level) => level > 0, 5000)).toBe(2)
    expect(rules()).toBe(0)
  })
})
