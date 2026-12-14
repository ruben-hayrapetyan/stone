/**
 * A shell block's input line takes the keys while the block runs, and gives them back when it ends (PROGRESS.md
 * decision 574, the user's answer to the third audit's files-search 9). The line showed, but the caret stayed in the
 * note, so an answer for `read` was typed into the code: `hello` made the block `helloread -r line`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes, ctl, newSession, ok, until } from './ctl'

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
const focused = (): string => evalIn('document.activeElement?.className ?? ""')
const code = 'read -r line\necho "got $line"'

describe('the input line of a shell block in a notebook (third audit, files-search 9)', () => {
  it('takes the keys when the block runs, so an answer goes to the block and not into the code', async () => {
    await addNotes(dir, vault, { 'Shell/Answer.md': `---\nnotebook: true\n---\n\n\`\`\`bash\n${code}\n\`\`\`\n` })
    ok(dir, 'press', 'Escape')
    ok(dir, 'call', 'openNote', '"Shell/Answer.md"', JSON.stringify({ keep: true, line: 5 }))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Shell/Answer.md')
    ok(dir, 'run', 'run-code-block')
    await until(focused, (name) => name.includes('cm-run__stdin'), 30_000)
    ok(dir, 'type', 'hello')
    ok(dir, 'press', 'Enter')
    await until(status, (text) => text.startsWith('Done'), 20_000)
    expect(output()).toBe('hello\ngot hello\n')
    expect(ok(dir, 'doc').content as string).toContain(`\`\`\`bash\n${code}\n\`\`\``)
  }, 60_000)

  it('gives the keys back to the note when the block ends', async () => {
    await until(focused, (name) => name.includes('cm-content'), 10_000)
    ok(dir, 'type', 'X')
    expect(ok(dir, 'doc').content as string).toContain('X')
  })
})
