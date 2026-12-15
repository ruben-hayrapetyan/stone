/**
 * A block that prints many short lines fast (PROGRESS.md decision 617, the fourth audit's figures-outputs 1). Each line
 * came as a message of its own, and each one drew the block's whole output again and joined it all for Copy: 50,000
 * lines printed in 48 ms held the window for 71 s, Stop included. The page here times its own frames all along.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const block = '.panes__pane[data-active="true"] .cm-run'
const status = (): string => evalIn(`document.querySelector('${block} .cm-run__status')?.innerText ?? ''`)
const shown = (): string =>
  evalIn(`[...document.querySelectorAll('${block} .cm-run__out > span')].map((s) => s.textContent).join('')`)

async function open(relPath: string, code: string): Promise<void> {
  await addNotesTo(dir, vault, { [relPath]: `---\nnotebook: false\n---\n\n\`\`\`python\n${code}\n\`\`\`\n` })
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify({ keep: true, line: 5 }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
}

/** The page's longest frame from now on; null when the page was reloaded meanwhile. */
function startTiming(): void {
  evalIn(`const t = (window.__frames = { worst: 0 });
    let last = performance.now();
    t.timer = setInterval(() => {
      const now = performance.now();
      t.worst = Math.max(t.worst, now - last);
      last = now;
    }, 50);
    1`)
}
const worstFrame = (): number | null =>
  evalIn(`const t = window.__frames; if (!t) null; else { clearInterval(t.timer); t.worst }`)

describe('a block that prints many short lines fast (decision 617)', () => {
  it('shows every line without holding the window', async () => {
    await open('Fast/Lines.md', 'for i in range(20000):\n    print(i)')
    startTiming()
    ok(dir, 'run', 'run-code-block')
    await until(status, (s) => s.startsWith('Done'), 120_000)
    await until(() => shown().length, (length) => length === 108_890, 10_000)
    const worst = worstFrame()
    expect(worst).not.toBeNull()
    expect(worst!).toBeLessThan(2000)
    expect(shown().endsWith('19998\n19999\n')).toBe(true)
  }, 180_000)

  it('stops a program that prints without end when asked', async () => {
    await open('Fast/Forever.md', 'import itertools\nfor i in itertools.count():\n    print(i)')
    startTiming()
    ok(dir, 'run', 'run-code-block')
    await until(() => shown().length, (length) => length > 100_000, 60_000)
    const asked = Date.now()
    ok(dir, 'run', 'run-code-block')
    await until(status, (s) => s.startsWith('Stopped'), 30_000)
    expect(Date.now() - asked).toBeLessThan(5000)
    const worst = worstFrame()
    expect(worst).not.toBeNull()
    expect(worst!).toBeLessThan(2000)
  }, 180_000)
})
