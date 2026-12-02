/**
 * Batch D of the VS Code features (PROGRESS.md): running code on another
 * machine over SSH, language servers in code blocks, and a debugger, driven
 * in the real app. The host, the servers and the debug adapter are scripts in
 * the throwaway folder, so nothing here leaves the machine.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
const bin = path.join(dir, 'bin')
const sshLog = path.join(dir, 'ssh-args.txt')

beforeAll(() => {
  fs.mkdirSync(bin)
  // Stands in for the host: records how it was called, then runs the remote command here.
  fs.writeFileSync(
    path.join(bin, 'ssh'),
    `#!/bin/sh\nprintf '%s\\n' "$@" > "${sshLog}"\nfor a; do last=$a; done\nexec /bin/sh -c "$last"\n`,
    { mode: 0o755 }
  )
  process.env.PATH = `${bin}:${process.env.PATH}`
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const addNotes = (files: Record<string, string>): Promise<void> => addNotesTo(dir, vault, files)
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

async function open(relPath: string, line?: number): Promise<void> {
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify({ keep: true, ...(line === undefined ? {} : { line }) }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
}

describe('19. running code on another machine', () => {
  // The run area of the note in front; another tab's editor may still be in the page.
  const inFront = ".panes__pane[data-active=\"true\"] .cm-run"
  const runText = (): string => evalIn(`document.querySelector('${inFront}')?.innerText ?? ''`)
  const note = (): string => evalIn(`document.querySelector('${inFront} .cm-run__note')?.innerText ?? ''`)

  it('sends the block to the host set in Settings and shows what it printed there', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ codeHost: 'devbox' }))
    await addNotes({ 'Remote/Bash.md': '---\nnotebook: true\n---\n\n```bash\necho "remote-$((40 + 2)) in $(basename "$PWD" | cut -c1-3)"\n```\n' })
    await open('Remote/Bash.md', 5)
    ok(dir, 'run', 'run-code-block')
    await until(runText, (text) => text.includes('remote-42 in tmp'), 15_000)
    const args = fs.readFileSync(sshLog, 'utf8').split('\n')
    expect(args.slice(0, 4)).toEqual(['-o', 'BatchMode=yes', '--', 'devbox'])
    // A notebook's blocks still run, one at a time, on the host; the line under the block says where.
    await until(note, (text) => text.includes('devbox'))
  })

  it('runs here again once the host is cleared', async () => {
    fs.rmSync(sshLog)
    ok(dir, 'call', 'updateSettings', JSON.stringify({ codeHost: '' }))
    await addNotes({ 'Remote/Here.md': '```bash\necho here-$((1 + 1))\n```\n' })
    await open('Remote/Here.md', 1)
    ok(dir, 'run', 'run-code-block')
    await until(runText, (text) => text.includes('here-2'), 15_000)
    expect(fs.existsSync(sshLog)).toBe(false)
  })

  it('says what is wrong with a host that is not one', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ codeHost: '-oProxyCommand=x' }))
    await open('Remote/Here.md', 1)
    ok(dir, 'run', 'run-code-block')
    await until(runText, (text) => text.includes('is not a host'), 15_000)
    expect(fs.existsSync(sshLog)).toBe(false)
    ok(dir, 'call', 'updateSettings', JSON.stringify({ codeHost: '' }))
  })
})
