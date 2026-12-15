/**
 * The editor's low items from the 2026-11-30 audit (PROGRESS.md decision 126):
 * one Mod+Z took back a whole sentence; Enter on an empty nested list item left a
 * line holding a space; Tab in prose indented the whole line; a run's output could
 * land below the window unseen; and in a very long note, markup jumped to stayed
 * raw until the caret moved.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const OUT = [
  '# Output',
  '',
  ...Array.from({ length: 14 }, (_, i) => `Line ${i} of the note.`),
  '',
  '```js',
  'for (let i = 0; i < 12; i++) console.log("row " + i)',
  '```',
  '',
  ...Array.from({ length: 30 }, (_, i) => `After ${i}.`)
].join('\n')

/** Long enough that the parser is still far behind when the note is opened at its end. */
const HUGE_ITEMS = 40_000
const HUGE = [
  '# Huge',
  '',
  ...Array.from({ length: HUGE_ITEMS }, (_, i) =>
    `item ${i} lorem *ipsum* **dolor** sit \`amet\` [link](http://x.y/${i}) consectetur${i % 7 === 0 ? '\n' : ''}`
  )
].join('\n')

beforeAll(() => {
  writeVault(vault, {
    'Undo.md': 'Start here.\n',
    'Lists.md': '- apple\n- banana\n',
    'Tab.md': 'Welcome home.\n',
    'Out.md': `${OUT}\n`,
    'Huge.md': `${HUGE}\n`,
    'Progress.md': "# Progress\n\n```bash\nprintf 'working\\r10%%\\r100%%\\ndone\\n'\n```\n"
  })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const content = (): string => ok(dir, 'doc').content as string
const lines = (): string[] => content().split('\n')
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

const open = async (relPath: string, opts: Record<string, unknown> = { keep: true }): Promise<void> => {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify(opts))
  await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath as string, (active) => active === relPath)
}

const press = (...keys: string[]): void => {
  for (const key of keys) ok(dir, 'press', key)
}

describe('1. undo, a word at a time', () => {
  it('takes back the last word typed with Mod+Z, then the one before it', async () => {
    await open('Undo.md')
    ok(dir, 'click', 'has=Start here')
    press('End')
    ok(dir, 'type', ' one two three')
    await until(() => lines()[0], (line) => line === 'Start here. one two three')
    press('Mod+z')
    await until(() => lines()[0], (line) => line === 'Start here. one two ')
    press('Mod+z')
    await until(() => lines()[0], (line) => line === 'Start here. one ')
  })

  it('takes back what was typed after Enter, then the line break, separately', async () => {
    press('End', 'Enter')
    ok(dir, 'type', 'next')
    await until(lines, (now) => now[1] === 'next')
    press('Mod+z')
    await until(lines, (now) => now[0] === 'Start here. one ' && now[1] === '')
    press('Mod+z')
    await until(content, (text) => text === 'Start here. one \n')
  })
})

describe('2. Enter on an empty list item', () => {
  it('steps an empty nested item out a level, leaving no line holding a space', async () => {
    await open('Lists.md')
    ok(dir, 'click', 'has=banana')
    press('End', 'Enter')
    ok(dir, 'type', 'blueberry')
    press('Tab', 'Enter', 'Enter')
    ok(dir, 'type', 'after')
    await until(content, (text) => text.includes('after'))
    expect(content()).toBe('- apple\n- banana\n  - blueberry\n- after\n')
  })

  it('ends the list on an empty top-level item, leaving the line empty', async () => {
    press('Enter', 'Enter')
    ok(dir, 'type', 'para')
    await until(content, (text) => text.includes('para'))
    expect(content()).toBe('- apple\n- banana\n  - blueberry\n- after\npara\n')
  })
})

describe('3. Tab in prose', () => {
  it('puts spaces at the caret, up to the next stop, rather than indenting the line', async () => {
    await open('Tab.md')
    ok(dir, 'click', 'has=Welcome home')
    press('Home', ...Array.from({ length: 7 }, () => 'ArrowRight'), 'Tab')
    await until(content, (text) => text !== 'Welcome home.\n')
    expect(content()).toBe('Welcome  home.\n')
  })

  it('still indents the lines of a selection', async () => {
    press('Home', 'Shift+End', 'Tab')
    await until(content, (text) => text.startsWith(' '))
    expect(content()).toBe('  Welcome  home.\n')
  })
})

describe('4. output of a run', () => {
  interface Spans {
    view: { top: number; bottom: number }
    bar: { top: number; bottom: number }
    out: { top: number; bottom: number }
    rows: number
  }
  const spans = (): Spans =>
    evalIn(`(() => {
      const scroller = document.querySelector('.panes__pane[data-active="true"] .note__scroll')
      const run = document.querySelector('.panes__pane[data-active="true"] .cm-run')
      const box = (el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) } }
      const out = run.querySelector('.cm-run__out')
      return { view: box(scroller), bar: box(run.querySelector('.cm-run__bar')), out: box(out), rows: out.hidden ? 0 : out.innerText.trim().split('\\n').length }
    })()`)

  const RUN = '.panes__pane[data-active="true"] .cm-run'

  /** The bar just above the window's bottom edge, so all of the output would fall below it. */
  const barAtTheBottom = async (): Promise<Spans> => {
    evalIn(`(() => {
      const scroller = document.querySelector('.panes__pane[data-active="true"] .note__scroll')
      const bar = document.querySelector('${RUN} .cm-run__bar').getBoundingClientRect()
      scroller.scrollTop += bar.bottom - (scroller.getBoundingClientRect().bottom - 8)
      return true
    })()`)
    return await until(spans, (now) => now.bar.bottom <= now.view.bottom && now.bar.bottom > now.view.bottom - 40)
  }

  it('comes into sight when it lands below the window, with the block’s bar kept in sight', async () => {
    await open('Out.md')
    await until(() => evalIn<number>(`document.querySelectorAll('${RUN}').length`), (n) => n === 1)
    const before = await barAtTheBottom()
    expect(before.rows).toBe(0)

    evalIn(`document.querySelector('${RUN} button').click(); true`)
    const after = await until(spans, (now) => now.rows === 12 && now.out.bottom <= now.view.bottom + 1, 15_000)
    expect(after.bar.top).toBeGreaterThanOrEqual(after.view.top)
    // No further than that: the last row sits on the window's bottom edge.
    expect(after.out.bottom).toBeGreaterThanOrEqual(after.view.bottom - 1)
  })

  it('scrolls no further when the output and the run’s end are drawn before the next frame', async () => {
    evalIn(`[...document.querySelectorAll('${RUN} .cm-run__act')].find((b) => b.textContent === 'Clear').click(); true`)
    expect((await barAtTheBottom()).rows).toBe(0)

    // The editor measures, and so scrolls, in an animation frame. Holding the frames back until the run has
    // drawn all of its output and its end puts every reveal it asked for into the same frame, as a busy page
    // does by itself now and then.
    evalIn(`(() => {
      const held = { frames: new Map(), next: 1, request: window.requestAnimationFrame, cancel: window.cancelAnimationFrame }
      window.__heldFrames = held
      window.requestAnimationFrame = (frame) => { held.frames.set(held.next, frame); return held.next++ }
      window.cancelAnimationFrame = (id) => { held.frames.delete(id) }
      document.querySelector('${RUN} button').click()
      return true
    })()`)
    const drawn = (): { rows: number; status: string } =>
      evalIn(`(() => {
        const run = document.querySelector('${RUN}')
        const out = run.querySelector('.cm-run__out')
        return { rows: out.hidden ? 0 : out.innerText.trim().split('\\n').length, status: run.querySelector('.cm-run__status')?.textContent ?? '' }
      })()`)
    await until(drawn, (now) => now.rows === 12 && now.status.startsWith('Done'), 15_000)
    const released = evalIn<number>(`(() => {
      const held = window.__heldFrames
      window.requestAnimationFrame = held.request
      window.cancelAnimationFrame = held.cancel
      const now = performance.now()
      for (const frame of held.frames.values()) frame(now)
      return held.frames.size
    })()`)
    expect(released).toBeGreaterThan(0)

    const after = await until(spans, (now) => now.rows === 12 && now.out.bottom <= now.view.bottom + 1)
    expect(after.bar.top).toBeGreaterThanOrEqual(after.view.top)
    expect(after.out.bottom).toBeGreaterThanOrEqual(after.view.bottom - 1)
  })
})

describe('4b. a progress line in the output (decision 167)', () => {
  const RUN = '.panes__pane[data-active="true"] .cm-run'

  it('shows the line as its last state, as a terminal does, and Copy takes what is shown', async () => {
    await open('Progress.md')
    await until(() => evalIn<number>(`document.querySelectorAll('${RUN}').length`), (n) => n === 1)
    evalIn(`(() => {
      navigator.clipboard.writeText = (text) => { window.copiedOutput = text; return Promise.resolve() }
      document.querySelector('${RUN} button').click()
      return true
    })()`)
    // Read once the block has ended and its output is all in: the run's result and its last line end reach the page
    // by different routes, in either order, and the last line end can come a moment after Done (decision 617 holds
    // it up to 50 ms); the 2026-12-15 gate read it without.
    const status = (): string => evalIn<string>(`document.querySelector('${RUN} .cm-run__status')?.innerText ?? ''`)
    await until(status, (text) => text.startsWith('Done'), 15_000)
    const shown = (): string => evalIn<string>(`document.querySelector('${RUN} .cm-run__out')?.textContent ?? ''`)
    expect(await until(shown, (text) => text.endsWith('\n'), 2000).catch(shown)).toBe('100%ing\ndone\n')
    evalIn(`[...document.querySelectorAll('${RUN} .cm-run__act')].find((b) => b.textContent === 'Copy').click(); true`)
    expect(await until(() => evalIn<string | null>('window.copiedOutput ?? null'), (text) => text !== null)).toBe('100%ing\ndone\n')
  })
})

describe('5. a very long note', () => {
  const rawShown = (): { shown: number; raw: number } =>
    evalIn(`(() => {
      const items = [...document.querySelectorAll('.panes__pane[data-active="true"] .cm-line')].filter((l) => /^item 39\\d\\d\\d /.test(l.textContent))
      return { shown: items.length, raw: items.filter((l) => l.textContent.includes('**')).length }
    })()`)

  it('draws the markup at its end once the parser gets there, without the caret having to move', async () => {
    await open('Huge.md')
    const last = HUGE_ITEMS + Math.ceil(HUGE_ITEMS / 7) + 2
    ok(dir, 'call', 'openNote', '"Huge.md"', JSON.stringify({ keep: true, line: last - 20 }))
    await until(rawShown, (now) => now.shown > 0, 15_000)
    // The caret's own line shows its markup, so one raw line is right.
    await until(rawShown, (now) => now.raw <= 1, 30_000)
  }, 60_000)
})
