/**
 * A paste holding formatted text comes in as markdown, as Obsidian's does (PROGRESS.md decision 553, the third audit's
 * editor 15). It came in as its plain words, `Hello bold link` / `one` / `two`, its bold, link and list lost. A copy
 * from a code editor, coloured spans alone, stays plain, and so does any paste into a code block.
 *
 * The paste is dispatched with its own clipboard data, so the system's clipboard is never touched.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plain.md': 'Formatted: \n\nCoded: \n\n```js\nlet a = \n```\n'
  })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Plain.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const content = (): string => ok(dir, 'doc').content as string

/** Pastes text and HTML after the words given, as a browser's paste event carries them. */
function pasteAfter(words: string, text: string, html: string): void {
  ok(dir, 'run', 'focus-note')
  const at = content().indexOf(words) + words.length
  ok(dir, 'select', String(at), String(at))
  ok(
    dir,
    'eval',
    `(() => {
      const data = new DataTransfer()
      data.setData('text/plain', ${JSON.stringify(text)})
      data.setData('text/html', ${JSON.stringify(html)})
      const target = document.querySelector('.note[data-focused="true"] .cm-content')
      target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })()`
  )
}

describe('pasting formatted text (third audit, editor 15)', () => {
  it('writes its bold, its link and its list as markdown', async () => {
    const html =
      '<meta charset="utf-8"><p>Hello <b>bold</b> <a href="https://x.org">link</a></p><ul><li>one</li><li>two</li></ul>'
    pasteAfter('Formatted: ', 'Hello bold link\none\ntwo', html)
    const pasted = 'Formatted: Hello **bold** [link](https://x.org)\n\n- one\n- two'
    expect(await until(content, (text) => text.includes('**bold**'), 10_000).catch(content)).toContain(pasted)
  })

  it('keeps a code editor’s copy, coloured spans alone, as its plain text', async () => {
    const html = '<div style="color: #d4d4d4;"><div><span style="color: #569cd6;">const</span> a_b = 2 * 3</div></div>'
    pasteAfter('Coded: ', 'const a_b = 2 * 3', html)
    expect(await until(content, (text) => text.includes('a_b'), 10_000)).toContain('Coded: const a_b = 2 * 3\n')
  })

  it('pastes plain text into a code block', async () => {
    pasteAfter('let a = ', '<b>x</b>', '<b>x</b>')
    expect(await until(content, (text) => text.includes('let a = <b>x</b>'), 10_000)).toContain('let a = <b>x</b>\n')
  })
})
