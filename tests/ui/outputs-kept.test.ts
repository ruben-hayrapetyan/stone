/**
 * A note keeps every block's output, however many blocks it has, and running a long note does not wipe another's
 * (PROGRESS.md decision 641, the fourth audit's figures-outputs 2). The cap counted blocks, 60 in all: running a note
 * of 65 blocks lost the first ones' output and status, and Split.md's two outputs from before.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const BLOCKS = 65
/** A Python block that prints `text`. */
const printing = (text: string): string => `\`\`\`python\nprint("${text}")\n\`\`\`\n`
const notebook = (title: string, blocks: string[]): string =>
  `---\nnotebook: true\n---\n\n# ${title}\n\n${blocks.join('\n')}`
const MANY = notebook('Many', Array.from({ length: BLOCKS }, (_, i) => printing(`block ${i}`)))
const SPLIT = notebook('Split', [printing('first output'), printing('second output')])

beforeAll(() => {
  writeVault(vault, { 'Many.md': MANY, 'Split.md': SPLIT })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** Each drawn block's output, top to bottom. */
const outputs = (): string[] => {
  const runs = "document.querySelectorAll('.panes__pane[data-active=\"true\"] .cm-run')"
  return evalIn<string[]>(`[...${runs}].map((run) => (run.querySelector('.cm-run__out')?.innerText ?? '').trim())`)
}
/** Each drawn block's run count and output, as `[3] block 0`, or the output alone when the count is gone. */
const counted = (): string[] => {
  const runs = "document.querySelectorAll('.panes__pane[data-active=\"true\"] .cm-run')"
  const part = (selector: string): string => `(run.querySelector('${selector}')?.innerText ?? '').trim()`
  const shown = `[${part('.cm-run__count')}, ${part('.cm-run__out')}].join(' ').trim()`
  return evalIn<string[]>(`[...${runs}].map((run) => ${shown})`)
}
const lineOf = (text: string, line: string): number => text.split('\n').indexOf(line) + 1

async function openAt(note: string, line: number): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(note), JSON.stringify({ keep: true, line }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === note)
}

describe('outputs kept (decision 641)', () => {
  it('keeps the first blocks’ output after a note of 65 blocks runs, and another note’s from before', async () => {
    await openAt('Split.md', 1)
    ok(dir, 'run', 'run-code-all')
    await until(outputs, (shown) => shown.includes('second output'), 30_000)

    await openAt('Many.md', 1)
    ok(dir, 'run', 'run-code-all')
    await openAt('Many.md', lineOf(MANY, `print("block ${BLOCKS - 1}")`))
    await until(outputs, (shown) => shown.includes(`block ${BLOCKS - 1}`), 60_000)

    // Each note opened again, so its blocks' outputs are drawn afresh from what was kept.
    await openAt('Split.md', 1)
    expect.soft(await until(outputs, (shown) => shown.includes('first output'), 3000).catch(outputs)).toEqual([
      'first output',
      'second output'
    ])
    await openAt('Many.md', lineOf(MANY, 'print("block 0")'))
    // The count too: a block dropped and drawn again from output still held kept the text alone.
    const first = await until(counted, (shown) => shown.some((s) => /^\[\d+\] block 0$/.test(s)), 3000).catch(counted)
    expect.soft(first.find((s) => s.endsWith('block 0'))).toMatch(/^\[\d+\] block 0$/)
  }, 120_000)
})
