/**
 * A code block or a figure in a callout or a quote is drawn as one, in the callout's tint or beside the quote's bar
 * (PROGRESS.md decision 664, the fourth audit's figures-outputs 10). A Python block in a `[!note]` read as two lines
 * of prose with no Run, and a chart in a callout as three lines of text.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const NOTE = [
  '# Nested',
  '',
  '> [!note] Code',
  '> ```python',
  '> for n in range(2):',
  '>     print("in a callout", n)',
  '> ```',
  '> After the code.',
  '',
  '> [!example] Chart',
  '> ```chart',
  '> x: 1..8',
  '> n^2',
  '> ```',
  '',
  '> A quote:',
  '> ```javascript',
  '> console.log("in a quote")',
  '> ```',
  '',
  'The end.'
]

beforeAll(async () => {
  writeVault(vault, { 'Nested.md': `${NOTE.join('\n')}\n` })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
  ok(dir, 'call', 'openNote', '"Nested.md"')
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Nested.md')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const note = '.note[data-focused="true"]'
/** Each run bar's classes, which carry the frame it is drawn in, top to bottom. */
const runFrames = (): string[] =>
  evalIn(`[...document.querySelectorAll('${note} .cm-run')].map((run) => run.className)`)

describe('a code block and a figure in a callout or a quote (decision 664)', () => {
  it('draws a run bar under each block, in the callout’s tint or beside the quote’s bar', async () => {
    const frames = await until(runFrames, (list) => list.length === 2, 10_000).catch(runFrames)
    expect(frames.length).toBe(2)
    expect(frames[0].split(' ')).toEqual(expect.arrayContaining(['cm-block--callout', 'tok-callout-note']))
    expect(frames[0].split(' ')).not.toContain('cm-block--callout-last')
    expect(frames[1].split(' ')).toContain('cm-block--quote')
  })

  it('draws the code on its plate, the fence’s info and marks hidden', () => {
    const lines = `[...document.querySelectorAll('${note} .cm-line.tok-line-code')]`
    const code = evalIn<string[]>(`${lines}.map((line) => line.innerText)`)
    expect(code).toEqual(expect.arrayContaining(['for n in range(2):', '    print("in a callout", n)']))
    expect(code.join('\n')).not.toMatch(/^>|```/m)
  })

  it('runs the block in the callout without its quote marks', async () => {
    ok(dir, 'call', 'openNote', '"Nested.md"', JSON.stringify({ keep: true, line: 5 }))
    ok(dir, 'run', 'run-code-block')
    const output = (): string => evalIn(`document.querySelector('${note} .cm-run .cm-run__out')?.innerText ?? ''`)
    expect(await until(output, (text) => text.includes('in a callout 1'), 20_000).catch(output)).toBe(
      'in a callout 0\nin a callout 1\n'
    )
  }, 40_000)

  it('draws the chart in the callout, in its tint', async () => {
    const chart = (): string =>
      evalIn(`document.querySelector('${note} .cm-embed--viz')?.closest('.cm-block--callout')?.className ?? ''`)
    expect((await until(chart, (classes) => classes !== '', 10_000).catch(chart)).split(' ')).toEqual(
      expect.arrayContaining(['tok-callout-example', 'cm-block--callout-last'])
    )
    expect(evalIn<number>(`document.querySelectorAll('${note} .cm-embed--viz svg').length`)).toBeGreaterThan(0)
  })
})
