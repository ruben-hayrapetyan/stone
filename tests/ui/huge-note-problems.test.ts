/**
 * A pause in typing in a very long note does not hold up the window while the note's problems are worked out again,
 * and they are still found as it is typed (PROGRESS.md decision 655, the fourth audit's long-sessions 11). The check
 * ran in the page 250 ms after each edit, and in a 60,000-line note it took 150 ms there, so a key typed after any
 * pause reached the screen 200 ms late.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const lines: string[] = ['# Huge', '']
  for (let i = 0; i < 60_000; i++) {
    if (i % 200 === 0) lines.push(`## Section ${i / 200}`, '')
    lines.push(`Line ${i} goes to [[Other]] and [the page](Other.md) with \`code\` and a word or two more.`)
  }
  writeVault(vault, { 'Huge.md': `${lines.join('\n')}\n`, 'Other.md': '# Other\n' })
  ok(dir, 'launch', '--vault', vault)
}, 180_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a pause in typing in a 60,000-line note (decision 655)', () => {
  it('runs no long task in the page while the note’s problems are found again', async () => {
    ok(dir, 'call', 'openNote', '"Huge.md"')
    await new Promise((r) => setTimeout(r, 3000))
    const longest = evalIn<number>(`(async () => {
      const longest = []
      const original = window.setTimeout
      window.setTimeout = function (fn, ms, ...rest) {
        if (typeof fn !== 'function') return original.call(window, fn, ms, ...rest)
        return original.call(window, function (...args) {
          const t0 = performance.now()
          try { return fn.apply(this, args) } finally { longest.push(performance.now() - t0) }
        }, ms, ...rest)
      }
      const view = document.querySelector('.cm-content').cmTile.view
      for (let i = 0; i < 3; i++) {
        const at = view.state.doc.line(30000).from
        view.dispatch({ changes: { from: at, insert: 'x' }, userEvent: 'input.type' })
        await new Promise((r) => original(r, 700))
      }
      window.setTimeout = original
      return Math.max(0, ...longest)
    })()`)
    expect(longest).toBeLessThan(60)
  })

  it('still marks a link to no note, typed into it', async () => {
    evalIn(`(() => {
      const view = document.querySelector('.cm-content').cmTile.view
      const at = view.state.doc.line(30000).from
      const typed = 'See [[Nowhere at all]]. '
      view.dispatch({
        changes: { from: at, insert: typed },
        selection: { anchor: at + typed.length },
        scrollIntoView: true,
        userEvent: 'input.type'
      })
      return true
    })()`)
    await until(
      () => evalIn<string[]>(`[...document.querySelectorAll('.cm-problem')].map((m) => m.textContent)`),
      (marks) => marks.some((text) => text.includes('Nowhere at all')),
      10_000
    )
  })
})
