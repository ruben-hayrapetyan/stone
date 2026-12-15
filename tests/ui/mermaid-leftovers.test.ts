/**
 * A Mermaid diagram that will not parse leaves nothing outside its own box (PROGRESS.md decision 647, the fourth
 * audit's figures-outputs 13). Mermaid's scratch element, with its error graphic, stayed on the page's body, outside
 * the app; opening the manual later slid the whole window up under it, the top bar gone off the top.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Broken.md': '# Broken\n\n```mermaid\ngraph TD\n  A --> (((\n```\n\nAfter the diagram.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a broken Mermaid diagram (decision 647)', () => {
  it('says it could not be drawn, in its own box', async () => {
    ok(dir, 'call', 'openNote', '"Broken.md"')
    const shown = "document.querySelector('.cm-embed--mermaid.cm-embed--missing') !== null"
    expect(await until(() => evalIn<boolean>(shown), Boolean, 15_000)).toBe(true)
  })

  it('leaves nothing of Mermaid’s on the page outside the app', () => {
    const outside = "[...document.body.children].filter((el) => /mermaid/.test(el.id)).map((el) => el.id)"
    expect(evalIn<string[]>(outside)).toEqual([])
  })

  it('keeps the window where it is when the manual opens', async () => {
    ok(dir, 'call', 'openDocs', '"figures"', JSON.stringify("Drawing a Java block's objects"))
    await until(() => evalIn<boolean>("document.querySelector('.docs') !== null"), Boolean, 5000)
    // The manual scrolls its section into view, which is what moved the page while it had more than the window.
    await new Promise((done) => setTimeout(done, 500))
    expect(evalIn<number>('document.scrollingElement.scrollTop')).toBe(0)
    expect(evalIn<number>("Math.round(document.querySelector('.titlebar').getBoundingClientRect().top)")).toBe(0)
  })
})
