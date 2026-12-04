/**
 * Pictures and tables under a block (PROGRESS.md decision 97): an image sent
 * the way iTerm2's imgcat sends one, HTML from Python's display(), a notebook
 * block's last value as a table, and a word about what cannot be shown.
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
const text = (): string => evalIn(`[...document.querySelectorAll('${block} .cm-run__out > span')].map((s) => s.textContent).join('')`)

async function run(relPath: string, content: string, line: number): Promise<void> {
  await addNotesTo(dir, vault, { [relPath]: content })
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify({ keep: true, line }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
  ok(dir, 'run', 'run-code-block')
  await until(status, (s) => s.startsWith('Done') || s.startsWith('Exit'), 30_000)
}

/** A 2×1 PNG, red then blue. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEElEQVR4nGP4z8DAwMDwHwAJ+gH/VB0sJgAAAABJRU5ErkJggg=='

describe('pictures and tables in a block’s output', () => {
  it('draws an image a program sends as iTerm2’s imgcat does, between its lines of text', async () => {
    await run('Rich/Cat.md', `---\nnotebook: false\n---\n\n\`\`\`bash\necho before\nprintf '\\033]1337;File=inline=1:${PNG}\\a'\necho after\n\`\`\`\n`, 5)
    await until(() => evalIn<number>(`document.querySelector('${block} .cm-run__figure')?.naturalWidth ?? 0`), (w) => w === 2)
    expect(text()).toBe('before\nafter\n')
    expect(evalIn<string[]>(`[...document.querySelector('${block} .cm-run__out').children].map((c) => c.tagName)`)).toEqual(['SPAN', 'IMG', 'SPAN'])
  }, 60_000)

  it('shows HTML from display() as a table in a frame of its own size', async () => {
    const code = 'from stone_display import display\nclass T:\n    def _repr_html_(self):\n        return "<table><tr><th>n</th></tr><tr><td>7</td></tr></table>"\ndisplay(T())'
    await run('Rich/Html.md', `---\nnotebook: false\n---\n\n\`\`\`python\n${code}\n\`\`\`\n`, 5)
    const table = (): string => evalIn(`document.querySelector('${block} .cm-run__html')?.contentDocument?.body?.innerText ?? ''`)
    await until(table, (t) => t.replace(/\s+/g, ' ').trim() === 'n 7')
    await until(() => evalIn<number>(`document.querySelector('${block} .cm-run__html').getBoundingClientRect().height`), (h) => h > 24 && h < 200)
  }, 60_000)

  it('shows a notebook block’s last value as a table, as Jupyter does', async () => {
    const code = 'class Frame:\n    def _repr_html_(self):\n        return "<table><tr><td>last value</td></tr></table>"\nFrame()'
    await run('Rich/Book.md', `---\nnotebook: true\n---\n\n\`\`\`python\n${code}\n\`\`\`\n`, 5)
    await until(() => evalIn<string>(`document.querySelector('${block} .cm-run__html')?.contentDocument?.body?.innerText ?? ''`), (t) => t.includes('last value'))
    expect(text()).toBe('')
  }, 60_000)

  it('says when something sent cannot be shown, instead of printing it', async () => {
    await run('Rich/Pdf.md', `---\nnotebook: false\n---\n\n\`\`\`bash\nprintf '\\033]5379;stone;application/pdf;eA==\\a'\n\`\`\`\n`, 5)
    expect(text()).toBe('[Output of type application/pdf cannot be shown, so it was left out.]\n')
  }, 60_000)
})
