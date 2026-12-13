/**
 * Typing into Settings. Each field saves as it is typed, and the store hears
 * back only once main has written the file; a field that showed the stored
 * value lost every key pressed in between, and the spaces of one that trimmed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const start = { clipperEnabled: true, snippets: [{ prefix: 'x', body: 'y' }] }
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify(start))
  ok(dir, 'run', 'settings')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const settings = (): Record<string, unknown> => ok(dir, 'state', 'settings').settings as Record<string, unknown>
const shown = (label: string): string => ok(dir, 'eval', `document.querySelector('[aria-label="${label}"]').value`).value as string

/** Types over whatever the field holds, at stone-ctl's speed, which is faster than anyone types. */
async function typeInto(label: string, text: string, saved: () => unknown): Promise<void> {
  ok(dir, 'click', `css=[aria-label="${label}"]`)
  ok(dir, 'press', 'Mod+A')
  ok(dir, 'type', text)
  await until(saved, (value) => value === text, 8000)
  expect(shown(label)).toBe(text)
}

describe('a field in Settings', () => {
  it('keeps every key typed into it, and saves the whole text', async () => {
    await typeInto('New notes folder', 'Daily notes/Inbox two', () => settings().inboxFolder)
    await typeInto('Clippings folder', 'Web clips', () => settings().clipFolder)
    await typeInto('Author printed on the cover page', 'Ada King Lovelace', () => settings().pdfAuthor)
  })

  it('keeps the spaces typed into a command, which it trims only around the whole', async () => {
    await typeInto('Path to the Claude CLI', '/opt/my tools/claude', () => settings().claudeCommand)
    await typeInto('Host that runs code blocks', 'me@devbox.local', () => settings().codeHost)
    const runner = (): unknown => (settings().codeRunners as Record<string, string>).python
    await typeInto('Command that runs a Python block', 'python3 -u -X dev', runner)
    const formatter = (): unknown => (settings().codeFormatters as Record<string, string>).python
    await typeInto('Command that formats a Python block', 'black -q -', formatter)
  })

  it('saves a command trimmed once typing is done, and shows it so', async () => {
    ok(dir, 'click', 'css=[aria-label="Command that formats a Python block"]')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', '  ruff format -  ')
    ok(dir, 'press', 'Tab')
    await until(() => (settings().codeFormatters as Record<string, string>).python, (cmd) => cmd === 'ruff format -', 8000)
    expect(shown('Command that formats a Python block')).toBe('ruff format -')
  })

  // A folder typed with a space at either end made a folder of that name beside the one meant (decision 446).
  it('saves a folder trimmed part by part once typing is done, and shows it so', async () => {
    for (const [label, key] of [
      ['New notes folder', 'inboxFolder'],
      ['Clippings folder', 'clipFolder']
    ]) {
      ok(dir, 'click', `css=[aria-label="${label}"]`)
      ok(dir, 'press', 'Mod+A')
      ok(dir, 'type', ' Daily notes / Inbox ')
      ok(dir, 'press', 'Tab')
      await until(() => settings()[key], (folder) => folder === 'Daily notes/Inbox', 8000)
      expect(shown(label)).toBe('Daily notes/Inbox')
    }
  })

  it('keeps every key typed into a snippet, in each of its fields', async () => {
    const snippet = (): Record<string, string> => (settings().snippets as Record<string, string>[])[0]
    await typeInto('Snippet prefix', 'sig', () => snippet().prefix)
    await typeInto('Snippet description', 'My signature line', () => snippet().description)
    await typeInto('Snippet text', 'Best wishes, $1 and more', () => snippet().body)
    expect(snippet()).toEqual({ prefix: 'sig', description: 'My signature line', body: 'Best wishes, $1 and more' })
  })
})
