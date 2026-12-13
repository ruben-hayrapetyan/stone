/**
 * A mail link writes a mail, a link Stone makes from a `www.` address reaches the page, and a link to anything else
 * says why it does not open (PROGRESS.md decision 377). A click on a mail link, which Stone makes from a pasted
 * `mailto:` address, was refused without a word, as was any other address that is not a web page; and a link made
 * from `www.example.com` was written without its scheme, which a click reads as a file in the vault.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const links = 'Write [to me](mailto:me@example.com) or fetch [the files](ftp://example.com/x).'
  writeVault(vault, { 'Links.md': `# Links\n\n${links}\n`, 'Made.md': '# Made\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
  ok(dir, 'run', 'focus-tree')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const toasts = (): string =>
  evalIn<string>("[...document.querySelectorAll('.toast')].map((toast) => toast.innerText).join('\\n')")
const click = (link: string): { external: unknown[] } =>
  ok(dir, 'click', `css=.note[data-focused="true"] ${link}`).events as { external: unknown[] }

describe('following a link that leaves Stone (decision 377)', () => {
  it('writes a mail to the address of a mail link', () => {
    expect(click('[data-href="mailto:me@example.com"]').external).toEqual([
      { kind: 'openExternal', target: 'mailto:me@example.com' }
    ])
    expect(toasts()).toBe('')
  })

  it('does not hand out any other kind of address, and says why', async () => {
    expect(click('[data-href="ftp://example.com/x"]').external).toEqual([])
    const said = await until(toasts, (text) => text.includes('ftp://'))
    expect(said).toContain('Stone opens web and mail links, and not "ftp://example.com/x".')
  })
})

describe('a link made from a www. address (decision 377)', () => {
  it('holds the address with its scheme', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Made.md'))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Made.md')
    ok(dir, 'select', '0', '--text', '# Made\n\nSee www.example.com today.\n')
    ok(dir, 'select', '12', '27')
    ok(dir, 'run', 'make-link')
    const text = (): string => (ok(dir, 'doc') as { content: string }).content
    expect(await until(text, (content) => content.includes(']('))).toContain('See [](https://www.example.com) today.')
  })
})
