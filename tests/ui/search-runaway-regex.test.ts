/**
 * A regular expression that takes too long is stopped, and Stone keeps answering (PROGRESS.md decision 480). The vault
 * search ran a typed pattern on Stone's main process, and one such as `(a+)+b` over a long run of a's takes time that
 * doubles with each a: until it ended, Stone answered nothing. The search now runs in a worker, stopped when one note
 * takes more than a few seconds, with a message.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Runs.md': `# Runs\n\n${'a'.repeat(29)}c\n`, 'Plain.md': '# Plain\n\nfind me here\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const search = (pattern: string): { said: string; took: number } => {
  const started = Date.now()
  const js = `window.stone.search.query(${JSON.stringify(pattern)}, { regex: true }).then(
    (hits) => 'found ' + hits.map((hit) => hit.relPath).join(', '),
    (error) => String(error.message)
  )`
  const said = ok(dir, 'eval', js).value as string
  return { said, took: Date.now() - started }
}

describe('a regular expression that runs too long in the vault search (decision 480)', () => {
  it('is stopped within seconds, saying why', () => {
    const { said, took } = search('(a+)+b')
    expect(said).toMatch(/stopped/i)
    expect(took).toBeLessThan(12_000)
  })

  it('leaves the next search to run as usual', () => {
    expect(search('find (me)').said).toBe('found Plain.md')
  })
})

describe('a search stopped for running too long, in the search view (third audit, files-search 2)', () => {
  const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
  const hits = (): number => evalIn<number>("document.querySelectorAll('.searchview .hit').length")
  const replaceAll =
    "[...document.querySelectorAll('.searchview__replace button')].find((b) => b.textContent === 'Replace all')"

  it('lists none of the search before it, and leaves Replace all off', async () => {
    ok(dir, 'run', 'search')
    await until(() => evalIn<boolean>("document.querySelector('.searchview input') !== null"), Boolean)
    ok(dir, 'eval', "document.querySelector('.filterbtn[data-tip=\"Regular expression\"]').click()")
    ok(dir, 'eval', "document.querySelector('.filterbtn[data-tip=\"Replace across the vault\"]').click()")
    ok(dir, 'click', 'css=.searchview input[aria-label="Search the vault"]')
    ok(dir, 'type', 'find')
    await until(hits, (count) => count === 1, 5000)
    ok(dir, 'click', 'css=.searchview__replace input')
    ok(dir, 'type', 'X')
    ok(dir, 'click', 'css=.searchview input[aria-label="Search the vault"]')
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', '(a+)+b')
    const toast = "document.querySelector('.toast__message')?.textContent ?? ''"
    await until(() => evalIn<string>(toast), (said) => /stopped/i.test(said), 15_000)
    const meta = "document.querySelector('.searchview__meta')?.textContent ?? ''"
    await until(() => evalIn<string>(meta), (said) => said !== 'Searching…', 5000)
    expect(hits()).toBe(0)
    expect(evalIn<boolean>(`${replaceAll}.disabled`)).toBe(true)
  })
})
