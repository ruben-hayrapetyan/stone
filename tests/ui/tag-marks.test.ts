/**
 * A tag in a script with combining marks is one tag everywhere Stone reads tags (PROGRESS.md decision 277). A tag
 * took letters and digits but no marks, so `#हिन्दी` was the tag `#ह`: in the tag list, in the editor's tag mark,
 * and to tag completion, which offered nothing once a vowel sign was typed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, KEYS, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Hindi.md': '# Hindi\n\nRead #हिन्दी today.\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Hindi.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a tag with a vowel sign in it (decision 277)', () => {
  it('is one tag in the tag list and in the editor', async () => {
    expect(await until(() => evalIn<{ tag: string }[]>('window.stone.vault.tags()').map((entry) => entry.tag), (tags) => tags.length > 0)).toEqual(['हिन्दी'])
    const marked = await until(
      () => evalIn<string[]>("[...document.querySelectorAll('.cm-content .tok-tag')].map((tag) => tag.dataset.tag)"),
      (tags) => tags.length > 0
    )
    expect(marked).toEqual(['हिन्दी'])
  })

  it('is offered by tag completion after a vowel sign', async () => {
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', '#हि')
    const offered = await until(() => evalIn<string>("document.querySelector('.cm-tooltip-autocomplete')?.innerText ?? ''"), (text) => text !== '', 5000)
    expect(offered).toContain('हिन्दी')
  })
})

describe('a `#` that starts no tag (third audit, editor 4)', () => {
  it('opens no suggestions, so Enter after `C#` starts a new line', async () => {
    ok(dir, 'press', 'Escape')
    ok(dir, 'select', '0', '--text', '\n')
    ok(dir, 'type', 'I write C#')
    // Long enough for suggestions to have opened, had they been going to.
    await new Promise((done) => setTimeout(done, 600))
    expect(evalIn<boolean>("Boolean(document.querySelector('.cm-tooltip-autocomplete'))")).toBe(false)
    ok(dir, 'type', '\nNext line')
    await until(() => ok(dir, 'doc').content as string, (text) => text.includes('Next line'))
    expect((ok(dir, 'doc').content as string).split('\n').slice(0, 2)).toEqual(['I write C#', 'Next line'])
  })
})
