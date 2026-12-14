/**
 * A note opened starts at its top; only a tab still open, or Back and Forward, comes back where it was (PROGRESS.md
 * decision 611, the user's report and answer of 2026-12-14). A note shown before came back where it had been left
 * however it was opened, from the sidebar after its tab had gone too, which read as the page left where another
 * note had been.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const long = (name: string): string =>
  `# ${name}\n\n${Array.from({ length: 300 }, (_, i) => `${name} line ${i}.`).join('\n\n')}\n`

beforeAll(() => {
  writeVault(vault, { 'Alpha.md': long('Alpha'), 'Beta.md': long('Beta'), 'Gamma.md': long('Gamma') })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const SCROLLER = '.note[data-focused="true"] .note__scroll'
const shown = (): { note: string; top: number } =>
  ok(
    dir,
    'eval',
    `({ note: document.querySelector('.note[data-focused="true"] .cm-host')?.dataset.docKey ?? '',
       top: Math.round(document.querySelector('${SCROLLER}')?.scrollTop ?? -1) })`
  ).value as { note: string; top: number }
const caretLine = (): number => (ok(dir, 'doc').selection as { line: number }).line

async function fromSidebar(name: string): Promise<{ note: string; top: number }> {
  ok(dir, 'click', `css=.sidebar >> text=${name}`)
  await until(shown, (now) => now.note === `${name}.md`, 5000)
  // Long enough for a position being brought back to arrive.
  await new Promise((done) => setTimeout(done, 600))
  return shown()
}

async function scrollDown(): Promise<number> {
  ok(dir, 'eval', `document.querySelector('${SCROLLER}').scrollTop = 4000`)
  return (await until(shown, (now) => now.top > 3000, 5000)).top
}

describe('a note opened (decision 611)', () => {
  it('starts at its top, caret and all, though it was shown before and left scrolled down', async () => {
    await fromSidebar('Alpha')
    await scrollDown()
    await fromSidebar('Beta')
    expect(await fromSidebar('Alpha')).toEqual({ note: 'Alpha.md', top: 0 })
    expect(caretLine()).toBeLessThan(5)
  })

  it('starts at its top after its tab was closed', async () => {
    ok(dir, 'click', '--double', 'css=.sidebar >> text=Gamma')
    await until(shown, (now) => now.note === 'Gamma.md', 5000)
    await scrollDown()
    ok(dir, 'run', 'close-tab')
    await fromSidebar('Beta')
    expect(await fromSidebar('Gamma')).toEqual({ note: 'Gamma.md', top: 0 })
  })

  it('in a tab still open comes back where it was when that tab is shown again', async () => {
    ok(dir, 'click', '--double', 'css=.sidebar >> text=Alpha')
    await until(shown, (now) => now.note === 'Alpha.md', 5000)
    const left = await scrollDown()
    ok(dir, 'click', '--double', 'css=.sidebar >> text=Gamma')
    await until(shown, (now) => now.note === 'Gamma.md', 5000)
    ok(dir, 'click', 'css=.tab >> text=Alpha')
    const back = await until(shown, (now) => now.note === 'Alpha.md' && now.top > 0, 5000).catch(shown)
    expect(Math.abs(back.top - left)).toBeLessThan(40)
  })
})
