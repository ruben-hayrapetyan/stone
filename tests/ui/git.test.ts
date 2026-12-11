/**
 * Git, read only (PROGRESS.md decision 98): nothing until the repository is
 * allowed, then the branch in the status bar, marks beside lines that differ
 * from the last commit, their old lines on a click, and comparing with the
 * last commit. The vault is a throwaway repository with a bare one as remote.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chunkAtLine, lineDiff, revertChunk } from '@shared/line-changes'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const remote = mkdtempSync(path.join(os.tmpdir(), 'stone-remote-'))

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid'
}
const git = (...args: string[]): string => execFileSync('git', args, { cwd: vault, env: GIT_ENV, encoding: 'utf8' })

beforeAll(() => {
  writeVault(vault, { 'Plan.md': 'one\ntwo\nthree\n' })
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main'], { cwd: remote })
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  git('remote', 'add', 'origin', remote)
  git('push', '-q', '-u', 'origin', 'main')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  relPath: string
  content: string
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const doc = (): Doc => ok(dir, 'doc') as Doc
const onDisk = (): string => readFileSync(path.join(vault, 'Plan.md'), 'utf8')
const editor = '.panes__pane[data-active="true"] .cm-editor'
const gitItem = (): string => evalIn(`document.querySelector('.status-bar__git')?.innerText.trim() ?? ''`)
const marks = (): string[] => evalIn(`[...document.querySelectorAll('${editor} .cm-git-mark')].map((m) => m.dataset.line + ':' + m.dataset.kind)`)

describe('before Git is allowed', () => {
  it('says the vault is in a repository, and runs no git: no branch and no marks', async () => {
    ok(dir, 'call', 'openNote', '"Plan.md"', '{"keep":true}')
    await until(() => doc(), (d) => d.relPath === 'Plan.md' && d.content !== null)
    await until(gitItem, (text) => text === 'Git')
    ok(dir, 'select', '0', '--text', 'one\nTWO\nthree\nfour\n')
    await until(() => onDisk(), (text) => text === 'one\nTWO\nthree\nfour\n', 10_000)
    await new Promise((done) => setTimeout(done, 1500))
    expect(marks()).toEqual([])
    expect(gitItem()).toBe('Git')
  })

  it('asks once, explaining why, and shows the branch when allowed', async () => {
    ok(dir, 'dialogs', '--answer', '0')
    ok(dir, 'click', 'css=.status-bar__git')
    const lastAsked = (): string => (ok(dir, 'dialogs') as { dialogs: { message: string }[] }).dialogs.at(-1)?.message ?? ''
    await until(lastAsked, (message) => message === 'Show this repository’s branch and changed lines?')
    await until(gitItem, (text) => text === 'main')
  })
})

describe('once Git is allowed', () => {
  it('marks the lines that differ from the last commit', async () => {
    await until(marks, (m) => m.length === 2)
    expect(marks()).toEqual(['2:modified', '4:added'])
  })

  it('shows a change’s old lines on a click of its mark, and puts them back', async () => {
    ok(dir, 'click', `css=${editor} .cm-git-mark[data-line="2"]`)
    await until(() => evalIn<string>(`document.querySelector('.cm-git-peek')?.innerText ?? ''`), (text) => text.includes('two'))
    ok(dir, 'click', 'css=.cm-git-peek >> text=Revert')
    await until(() => doc().content, (text) => text === 'one\ntwo\nthree\nfour\n')
    await until(() => onDisk(), (text) => text === 'one\ntwo\nthree\nfour\n', 10_000)
    await until(marks, (m) => m.join() === '4:added')
  })

  it('closes a change’s old lines on Escape, and when the caret moves (decision 159)', async () => {
    const peekShown = (): boolean => evalIn<boolean>(`Boolean(document.querySelector('.cm-git-peek'))`)
    ok(dir, 'click', `css=${editor} .cm-content`)
    ok(dir, 'click', `css=${editor} .cm-git-mark[data-line="4"]`)
    await until(peekShown, (shown) => shown)
    ok(dir, 'press', 'Escape')
    await until(peekShown, (shown) => !shown)
    ok(dir, 'click', `css=${editor} .cm-git-mark[data-line="4"]`)
    await until(peekShown, (shown) => shown)
    ok(dir, 'select', '0')
    await until(peekShown, (shown) => !shown)
  })

  it('compares the note with its last commit', async () => {
    ok(dir, 'run', 'compare-with-last-commit')
    await until(() => evalIn<string>(`document.querySelector('${editor} .cm-compare')?.innerText.replace(/\\s+/g, ' ') ?? ''`), (text) => text.startsWith('Comparing with the last commit 1 change'))
    ok(dir, 'click', `css=${editor} .cm-compare >> text=Done`)
  })

  it('compares in the split being worked in, with the note open in two (decision 159)', async () => {
    const comparing = (pane: 'true' | 'false'): boolean => evalIn<boolean>(`Boolean(document.querySelector('.panes__pane[data-active="${pane}"] .cm-compare'))`)
    ok(dir, 'run', 'split')
    await until(() => evalIn<number>(`document.querySelectorAll('.panes__pane .cm-editor').length`), (n) => n === 2)
    ok(dir, 'click', `css=${editor} .cm-content`)
    ok(dir, 'run', 'compare-with-last-commit')
    await until(() => comparing('true') || comparing('false'), (shown) => shown)
    expect([comparing('true'), comparing('false')]).toEqual([true, false])
    ok(dir, 'click', `css=${editor} .cm-compare >> text=Done`)
    ok(dir, 'call', 'closePane', '1')
    await until(() => evalIn<number>(`document.querySelectorAll('.panes__pane .cm-editor').length`), (n) => n === 1)
  })

  it('follows a commit made outside Stone: the marks go, and the branch counts it as not pushed', async () => {
    git('commit', '-q', '-am', 'four')
    ok(dir, 'run', 'refresh-git')
    await until(marks, (m) => m.length === 0, 10_000)
    await until(gitItem, (text) => text === 'main ↑1', 10_000)
  })

  it('notices a new commit on its own, without being asked', async () => {
    writeFileSync(path.join(vault, 'Plan.md'), 'one\ntwo\nthree\nfour\nfive\n')
    git('commit', '-q', '-am', 'five')
    await until(gitItem, (text) => text === 'main ↑2', 20_000)
  }, 40_000)
})

// Decision 137: diffing a long note whose lines moved takes about half a second, too long to do on every key.
describe('on a long note whose paragraphs moved', () => {
  const PARAGRAPHS = Array.from({ length: 500 }, (_, i) => Array.from({ length: 9 }, (_, j) => `Paragraph ${i}, line ${j}.`).join('\n'))
  const COMMITTED = PARAGRAPHS.join('\n\n') + '\n'
  // 37 shares no factor with 500, so every paragraph but the first moves.
  const MOVED = PARAGRAPHS.map((_, i) => PARAGRAPHS[(i * 37) % 500]).join('\n\n') + '\n'
  const SLOWEST_KEY_MS = 150
  const SLOWEST_TASK_MS = 250
  const markedLines = (): number[] => marks().map((mark) => Number(mark.split(':')[0]))

  it('marks the moved lines and leaves the first paragraph unmarked', async () => {
    writeFileSync(path.join(vault, 'Long.md'), COMMITTED)
    git('add', 'Long.md')
    git('commit', '-q', '-m', 'long')
    writeFileSync(path.join(vault, 'Long.md'), MOVED)
    ok(dir, 'run', 'refresh-git')
    await until(() => ok(dir, 'state', 'notes').notes as { relPath: string }[], (notes) => notes.some((note) => note.relPath === 'Long.md'))
    ok(dir, 'call', 'openNote', '"Long.md"', '{"keep":true}')
    await until(() => doc(), (d) => d.relPath === 'Long.md' && d.content === MOVED, 10_000)
    await until(markedLines, (lines) => lines.length > 0, 20_000)
    expect(markedLines()[0]).toBeGreaterThan(10)
  }, 40_000)

  it('answers each key at once, and marks the typed line once typing stops', async () => {
    ok(dir, 'select', String('Paragraph 0, line 0.'.length))
    evalIn(`window.__keyTimes = []
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (/^key|input$/.test(entry.name)) window.__keyTimes.push(Math.round(entry.duration))
      }).observe({ type: 'event', durationThreshold: 16 })
      true`)
    ok(dir, 'type', ' Edited')
    const keyTimes = evalIn<number[]>('window.__keyTimes')
    expect(Math.max(0, ...keyTimes), `each key's time to the next paint, in ms: ${keyTimes.join(', ')}`).toBeLessThan(SLOWEST_KEY_MS)
    await until(marks, (m) => m.includes('1:modified'), 10_000)
  }, 60_000)

  it('peeks at and reverts the right lines from a mark clicked as soon as a line is added above it', async () => {
    ok(dir, 'select', '0')
    const before = doc().content.split('\n')
    const marked = markedLines().find((line) => line > 1 && before[line - 1] !== '')!
    // One page call, so the click comes before the marks are worked out again; the peek then waits for a fresh diff. A line's text ends with its own words, after any drag handle.
    const peek = evalIn<string>(`(async () => {
      document.execCommand('insertText', false, 'A new first line\\n')
      await new Promise((done) => setTimeout(done, 0))
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))
      const line = [...document.querySelectorAll('${editor} .cm-line')].find((element) => element.textContent.endsWith(${JSON.stringify(before[marked - 1])}))
      const top = line.getBoundingClientRect().top
      const mark = [...document.querySelectorAll('${editor} .cm-git-mark')].find((element) => Math.abs(element.getBoundingClientRect().top - 3 - top) < 2)
      mark.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
      for (let waited = 0; waited < 10000 && !document.querySelector('.cm-git-peek__old'); waited += 50) {
        await new Promise((done) => setTimeout(done, 50))
      }
      return document.querySelector('.cm-git-peek__old')?.textContent ?? ''
    })()`)
    const current = doc().content
    expect(current.startsWith('A new first line\nParagraph 0, line 0. Edited\n')).toBe(true)
    const chunk = chunkAtLine(lineDiff(COMMITTED, current), marked, current.split('\n').length)!
    expect(peek).toBe(COMMITTED.split('\n').slice(chunk.fromA, chunk.toA).join('\n'))
    ok(dir, 'click', 'css=.cm-git-peek >> text=Revert')
    await until(() => doc().content, (text) => text === revertChunk(current, COMMITTED, chunk))
  }, 60_000)

  // Decision 138: the diff that follows a pause runs in a worker, so a key typed meanwhile does not wait for it.
  it('keeps the page free while it works the marks out again', async () => {
    const text = doc().content
    const words = 'Paragraph 0, line 1.'
    const at = text.indexOf(words) + words.length
    const line = text.slice(0, at).split('\n').length
    expect(marks()).not.toContain(`${line}:modified`)
    ok(dir, 'select', String(at))
    evalIn(`window.__longTasks = []
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__longTasks.push(Math.round(entry.duration))
      }).observe({ type: 'longtask' })
      true`)
    ok(dir, 'type', ' Again')
    await until(marks, (m) => m.includes(`${line}:modified`), 10_000)
    const longTasks = evalIn<number[]>('window.__longTasks')
    expect(Math.max(0, ...longTasks), `the page's tasks over 50 ms, in ms: ${longTasks.join(', ')}`).toBeLessThan(SLOWEST_TASK_MS)
  }, 60_000)
})

describe('a note written with CRLF line endings', () => {
  const crlfOnDisk = (): string => readFileSync(path.join(vault, 'Crlf.md'), 'utf8')
  const shownText = (): string => evalIn(`document.querySelector('${editor} .cm-content')?.innerText ?? ''`)
  const shownLines = (): number => evalIn(`document.querySelectorAll('${editor} .cm-content .cm-line').length`)

  it('marks only the line typed in, and is saved with CRLF still', async () => {
    writeFileSync(path.join(vault, 'Crlf.md'), '# Windows\r\n\r\nLine one.\r\nLine two.\r\n')
    git('-c', 'core.autocrlf=false', 'add', 'Crlf.md')
    git('commit', '-q', '-m', 'crlf')
    ok(dir, 'run', 'refresh-git')
    await until(() => ok(dir, 'state', 'notes').notes as { relPath: string }[], (notes) => notes.some((note) => note.relPath === 'Crlf.md'))
    ok(dir, 'call', 'openNote', '"Crlf.md"', '{"keep":true}')
    await until(() => doc(), (d) => d.relPath === 'Crlf.md' && d.content !== null)
    ok(dir, 'click', `css=${editor} .cm-content >> has=Line two.`)
    ok(dir, 'press', 'End')
    ok(dir, 'type', ' More')
    await until(crlfOnDisk, (text) => text.includes('More'), 8000)
    expect(crlfOnDisk()).toBe('# Windows\r\n\r\nLine one.\r\nLine two. More\r\n')
    await until(marks, (m) => m.length > 0, 10_000)
    await new Promise((done) => setTimeout(done, 500))
    expect(marks()).toEqual(['4:modified'])
  })

  it('shows a change made outside Stone with the lines it has on disk, and no more', async () => {
    writeFileSync(path.join(vault, 'Crlf.md'), '# Windows\r\n\r\nLine one changed.\r\nLine two. More\r\n')
    await until(shownText, (text) => text.includes('changed'), 8000)
    expect(shownLines()).toBe(5)
  })
})

describe('comparing a note scrolled under its sticky heading (decision 160)', () => {
  const HEADED = '# Headed note\n\n' + Array.from({ length: 300 }, (_, i) => `Line ${i}.`).join('\n') + '\n'
  const box = (selector: string): { top: number; bottom: number }[] =>
    evalIn(`[...document.querySelectorAll('${editor} ${selector}')].map((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom } })`)

  it('keeps the heading below the compare bar, so the bar’s buttons can be clicked', async () => {
    writeFileSync(path.join(vault, 'Headed.md'), HEADED)
    git('add', 'Headed.md')
    git('commit', '-q', '-m', 'headed')
    ok(dir, 'run', 'refresh-git')
    await until(() => ok(dir, 'state', 'notes').notes as { relPath: string }[], (notes) => notes.some((note) => note.relPath === 'Headed.md'))
    ok(dir, 'call', 'openNote', '"Headed.md"', '{"keep":true}')
    await until(() => doc(), (d) => d.relPath === 'Headed.md' && d.content === HEADED, 10_000)
    ok(dir, 'select', String(HEADED.length - 1))
    ok(dir, 'type', 'Q')
    await until(() => box('.sticky-scroll__row').length, (rows) => rows > 0)
    ok(dir, 'run', 'compare-with-last-commit')
    await until(() => box('.cm-compare').length, (bars) => bars === 1)
    await until(() => box('.sticky-scroll__row')[0]?.top ?? 0, (top) => top >= box('.cm-compare')[0].bottom - 1)
    ok(dir, 'click', `css=${editor} .cm-compare >> label=Next change`)
    ok(dir, 'click', `css=${editor} .cm-compare >> text=Done`)
  })
})

describe('a change beside a heading (decision 165)', () => {
  const HEADS = '# Heads\n\nbody\n\n## Section\n\ntext\n'
  const peekShown = (): boolean => evalIn(`document.querySelector('${editor} .cm-git-peek') !== null`)

  it('opens the old lines from the mark beside a changed heading, not the heading’s fold button, the caret on it or not', async () => {
    writeFileSync(path.join(vault, 'Heads.md'), HEADS)
    git('add', 'Heads.md')
    git('commit', '-q', '-m', 'heads')
    ok(dir, 'run', 'refresh-git')
    await until(() => ok(dir, 'state', 'notes').notes as { relPath: string }[], (notes) => notes.some((note) => note.relPath === 'Heads.md'))
    ok(dir, 'call', 'openNote', '"Heads.md"', '{"keep":true}')
    await until(() => doc(), (d) => d.relPath === 'Heads.md' && d.content === HEADS, 10_000)
    ok(dir, 'select', String(HEADS.indexOf('Section') + 'Section'.length))
    ok(dir, 'type', ' two')
    await until(marks, (list) => list.includes('5:modified'))
    ok(dir, 'click', `css=${editor} .cm-git-mark[data-line="5"]`)
    await until(peekShown, (shown) => shown)
    ok(dir, 'press', 'Escape')
    await until(peekShown, (shown) => !shown)
    ok(dir, 'select', String(HEADS.indexOf('body')))
    ok(dir, 'click', `css=${editor} .cm-git-mark[data-line="5"]`)
    await until(peekShown, (shown) => shown)
    expect(doc().content).toContain('## Section two')
  })
})

describe('changes inside a table, a math block and the properties (decision 165)', () => {
  const BLOCKS = [
    '---', 'status: draft', '---', '# Blocks', '', 'Intro line.', '', '```python', 'x = 1', 'y = 2', 'print(x + y)', '```', '',
    '| Name | Value |', '| ---- | ----- |', '| a    | 1     |', '| b    | 2     |', '', '> A quote line.', '', '$$', 'E = mc^2', '$$', '', 'Outro line.', ''
  ].join('\n')
  const CHANGED = BLOCKS.replace('status: draft', 'status: done')
    .replace('y = 2', 'y = 3')
    .replace('| b    | 2     |', '| b    | 9     |')
    .replace('> A quote line.', '> A quote line changed.')
    .replace('E = mc^2', 'E = mc^3')
  const OLD = ['status: draft', 'y = 2', '| b    | 2     |', '> A quote line.', 'E = mc^2']

  it('marks each changed line, the ones a table, math or the properties draw over too', async () => {
    writeFileSync(path.join(vault, 'Blocks.md'), BLOCKS)
    git('add', 'Blocks.md')
    git('commit', '-q', '-m', 'blocks')
    writeFileSync(path.join(vault, 'Blocks.md'), CHANGED)
    ok(dir, 'run', 'refresh-git')
    await until(() => ok(dir, 'state', 'notes').notes as { relPath: string }[], (notes) => notes.some((note) => note.relPath === 'Blocks.md'))
    ok(dir, 'call', 'openNote', '"Blocks.md"', '{"keep":true}')
    await until(() => doc(), (d) => d.relPath === 'Blocks.md' && d.content === CHANGED, 10_000)
    await until(() => evalIn<boolean>(`document.querySelector('${editor} .cm-table') !== null`), (drawn) => drawn)
    await until(marks, (list) => ['2', '10', '17', '19', '22'].every((line) => list.includes(`${line}:modified`)), 10_000)
    ok(dir, 'click', `css=${editor} .cm-git-mark[data-line="17"]`)
    await until(() => evalIn<string>(`document.querySelector('${editor} .cm-git-peek__old')?.textContent ?? ''`), (old) => old === '| b    | 2     |')
    ok(dir, 'press', 'Escape')
  })

  it('shows every change in the comparison, with its old lines and a Revert, those inside a table or math too', async () => {
    ok(dir, 'run', 'compare-with-last-commit')
    // The table row and the quote, one blank line apart, are one change to the comparison, as @codemirror/merge groups them.
    await until(() => evalIn<string>(`document.querySelector('${editor} .cm-compare__count')?.textContent ?? ''`), (count) => count === '4 changes')
    const deleted = (): string => evalIn(`[...document.querySelectorAll('${editor} .cm-deletedChunk')].map((chunk) => chunk.textContent).join('|')`)
    await until(deleted, (text) => OLD.every((line) => text.includes(line)))
    expect(evalIn<number>(`document.querySelectorAll('${editor} .cm-compare__revert').length`)).toBe(4)
    ok(dir, 'click', `css=${editor} .cm-compare >> text=Done`)
  })
})

describe('comparing before Git is allowed (decision 166)', () => {
  const other = newSession()
  const gitThere = (...args: string[]): string => execFileSync('git', args, { cwd: other.vault, env: GIT_ENV, encoding: 'utf8' })

  beforeAll(() => {
    writeVault(other.vault, { 'Plan.md': 'one\ntwo\n' })
    gitThere('init', '-q', '-b', 'main')
    gitThere('add', '-A')
    gitThere('commit', '-q', '-m', 'first')
    writeFileSync(path.join(other.vault, 'Plan.md'), 'one\nTWO\n')
    ok(other.dir, 'launch', '--vault', other.vault)
  }, 120_000)

  afterAll(() => {
    ctl(other.dir, 'quit')
  })

  it('compares once the question is answered, without being asked again', async () => {
    ok(other.dir, 'call', 'openNote', '"Plan.md"', '{"keep":true}')
    await until(() => ok(other.dir, 'doc') as Doc, (d) => d.relPath === 'Plan.md' && d.content === 'one\nTWO\n', 10_000)
    ok(other.dir, 'dialogs', '--answer', '0')
    ok(other.dir, 'run', 'compare-with-last-commit')
    await until(() => ok(other.dir, 'eval', `document.querySelectorAll('${editor} .cm-compare').length`).value as number, (bars) => bars === 1, 10_000)
  })
})

describe('a repository Git cannot read (decision 167)', () => {
  const broken = newSession()
  const evalThere = <T>(js: string): T => ok(broken.dir, 'eval', js).value as T

  beforeAll(() => {
    writeVault(broken.vault, { 'Plan.md': 'one\n' })
    // An empty .git folder: the vault looks like a repository, and git cannot read it.
    mkdirSync(path.join(broken.vault, '.git'))
    ok(broken.dir, 'launch', '--vault', broken.vault)
  }, 120_000)

  afterAll(() => {
    ctl(broken.dir, 'quit')
  })

  it('says so where the branch would be, rather than showing an empty button', async () => {
    ok(broken.dir, 'call', 'openNote', '"Plan.md"', '{"keep":true}')
    await until(() => evalThere<boolean>(`document.querySelector('.status-bar__git--off') !== null`), (shown) => shown, 10_000)
    ok(broken.dir, 'dialogs', '--answer', '0')
    ok(broken.dir, 'click', 'css=.status-bar__git--off')
    const item = await until(
      () => evalThere<{ text: string; title: string } | null>(`(() => {
        const button = document.querySelector('.status-bar__git')
        return button && !button.classList.contains('status-bar__git--off') ? { text: button.textContent, title: button.title } : null
      })()`),
      (found) => found !== null,
      10_000
    )
    expect(item).toEqual({ text: 'Git', title: 'Git could not read this repository. Click to try again' })
  })
})

describe('the Git commands where they have nothing to do (decision 168)', () => {
  const plain = newSession()
  const toasts = (): string[] => (ok(plain.dir, 'state', 'toasts').toasts as Array<{ message: string }>).map((toast) => toast.message)

  beforeAll(() => {
    writeVault(plain.vault, { 'Plan.md': 'one\n' })
    ok(plain.dir, 'launch', '--vault', plain.vault)
  }, 120_000)

  afterAll(() => {
    ctl(plain.dir, 'quit')
  })

  it('say the vault is not in a Git repository, rather than nothing', async () => {
    ok(plain.dir, 'run', 'refresh-git')
    await until(toasts, (said) => said.includes('This vault is not in a Git repository.'))
    ok(plain.dir, 'call', 'dismissAllToasts')
    ok(plain.dir, 'run', 'allow-git')
    await until(toasts, (said) => said.includes('This vault is not in a Git repository.'))
  })
})

describe('Show Git for this vault once it is shown (decision 168)', () => {
  it('says Git is already shown, rather than nothing', async () => {
    ok(dir, 'call', 'dismissAllToasts')
    ok(dir, 'run', 'allow-git')
    await until(
      () => (ok(dir, 'state', 'toasts').toasts as Array<{ message: string }>).map((toast) => toast.message),
      (said) => said.includes('Git is already shown for this vault.')
    )
  })
})

describe('the comparison counts the changes the marks show (decision 174)', () => {
  const counted = newSession()
  const gitThere = (...args: string[]): string => execFileSync('git', args, { cwd: counted.vault, env: GIT_ENV, encoding: 'utf8' })
  const evalThere = <T>(js: string): T => ok(counted.dir, 'eval', js).value as T
  const OLD_TEXT = 'gamma!\nbeta\ngamma!\n'
  const NEW_TEXT = 'beta\ndelta\ngamma\nbeta\n'

  beforeAll(() => {
    writeVault(counted.vault, { 'Plan.md': OLD_TEXT })
    gitThere('init', '-q', '-b', 'main')
    gitThere('add', '-A')
    gitThere('commit', '-q', '-m', 'first')
    writeFileSync(path.join(counted.vault, 'Plan.md'), NEW_TEXT)
    ok(counted.dir, 'launch', '--vault', counted.vault)
  }, 120_000)

  afterAll(() => {
    ctl(counted.dir, 'quit')
  })

  it('shows as two changes the two the gutter marks, where the comparison’s own diff of characters made one', async () => {
    expect(lineDiff(OLD_TEXT, NEW_TEXT)).toHaveLength(2)
    ok(counted.dir, 'call', 'openNote', '"Plan.md"', '{"keep":true}')
    await until(() => ok(counted.dir, 'doc') as Doc, (d) => d.relPath === 'Plan.md' && d.content === NEW_TEXT, 10_000)
    ok(counted.dir, 'dialogs', '--answer', '0')
    ok(counted.dir, 'run', 'compare-with-last-commit')
    await until(() => evalThere<string>(`document.querySelector('${editor} .cm-compare__count')?.textContent ?? ''`), (count) => count !== '', 10_000)
    expect(evalThere<string>(`document.querySelector('${editor} .cm-compare__count').textContent`)).toBe('2 changes')
    expect(evalThere<number>(`document.querySelectorAll('${editor} .cm-compare__revert').length`)).toBe(2)
  })
})
