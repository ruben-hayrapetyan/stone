/**
 * A line a notebook block writes to its error stream and the next line it prints stay lines of their own (PROGRESS.md
 * decision 685, the fourth audit's figures-outputs 16). The reader holds each stream's last newline until it knows a
 * marker does not follow (decision 163), and passed ordinary output's on before the error stream's, but not the error
 * stream's before ordinary output: Node showed `to stderrto stdout` and a blank line, and Bash `bash errbash out`.
 * Real Node and Bash.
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
const output = (): string => evalIn(`document.querySelector('${block} .cm-run__out')?.innerText ?? ''`)
const status = (): string => evalIn(`document.querySelector('${block} .cm-run__status')?.innerText ?? ''`)

async function runInNotebook(relPath: string, language: string, code: string): Promise<string> {
  await addNotesTo(dir, vault, { [relPath]: `---\nnotebook: true\n---\n\n\`\`\`${language}\n${code}\n\`\`\`\n` })
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify({ keep: true, line: 5 }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
  ok(dir, 'run', 'run-code-block')
  await until(status, (text) => text.startsWith('Done'), 30_000)
  return output()
}

describe('the error stream and the next line printed (decision 685)', () => {
  it('stay on lines of their own in Node', async () => {
    // A pause between the two, so they reach Stone apart as they do when a program prints between its warnings.
    const code = ['console.error("to stderr")', 'const until = Date.now() + 200', 'while (Date.now() < until) {}']
      .concat('console.log("to stdout")')
      .join('\n')
    const shown = await runInNotebook('Streams/Node.md', 'javascript', code)
    expect(shown).toBe('to stderr\nto stdout\n')
  }, 60_000)

  it('stay on lines of their own in Bash', async () => {
    const shown = await runInNotebook('Streams/Bash.md', 'bash', 'echo "bash err" >&2\nsleep 0.2\necho "bash out"')
    expect(shown).toBe('bash err\nbash out\n')
  }, 60_000)
})
