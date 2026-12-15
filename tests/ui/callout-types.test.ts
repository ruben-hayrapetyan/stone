/**
 * A callout whose type holds a hyphen, as Obsidian's custom callouts do, is drawn as a callout with its marker hidden
 * (PROGRESS.md decision 324). It was a plain quote that showed `[!my-tip]`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const NOTE = '# Tips\n\n> [!my-tip] Remember\n> Water the plants.\n\nThe end.\n'
/** Obsidian's callout types, each with its aliases (third audit, editor 9). */
const TYPES: Record<string, string[]> = {
  note: [],
  info: [],
  todo: [],
  abstract: ['summary', 'tldr'],
  tip: ['hint', 'important'],
  success: ['check', 'done'],
  question: ['help', 'faq'],
  warning: ['caution', 'attention'],
  failure: ['fail', 'missing'],
  danger: ['error'],
  bug: [],
  example: [],
  quote: ['cite']
}
const KINDS = [...Object.entries(TYPES).flatMap(([type, aliases]) => [type, ...aliases]), 'my-thing']

beforeAll(() => {
  writeVault(vault, { 'Tips.md': NOTE, 'Kinds.md': KINDS.map((kind) => `> [!${kind}] ${kind}`).join('\n\n') })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Tips.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a callout whose type holds a hyphen (decision 324)', () => {
  it('is drawn as a callout, its marker hidden', async () => {
    await until(() => evalIn<boolean>(`document.querySelector('.cm-content')?.innerText.includes('The end.') ?? false`), Boolean, 15_000)
    ok(dir, 'run', 'focus-note')
    ok(dir, 'select', String(NOTE.length))
    const line = await until(
      () => evalIn<{ callout: boolean; text: string } | null>(
        `(() => { const el = [...document.querySelectorAll('.cm-line')].find((l) => l.innerText.includes('Remember')); return el ? { callout: el.classList.contains('tok-line-callout'), text: el.innerText } : null })()`
      ),
      (found) => found !== null && found.callout,
      5000
    )
    // The line also holds the block handle, `⠿`, so its words are looked for rather than matched whole.
    expect(line!.text).toContain('Remember')
    expect(line!.text).not.toContain('[!')
  })
})

describe('Obsidian’s callout types and their aliases (third audit, editor 9)', () => {
  /** Each callout's tint and glyph, by its title, which is its type. */
  const looks = (): Record<string, string> =>
    evalIn(`Object.fromEntries([...document.querySelectorAll('.tok-line-callout-first')].map((line) => [
      line.innerText.replace(/[^a-z-]/g, ''),
      getComputedStyle(line).getPropertyValue('--callout-bg').trim() + ' ' + getComputedStyle(line, '::before').content
    ]))`)

  it('are each drawn in their type’s tint and glyph, and none as an unknown type is', async () => {
    ok(dir, 'resize', '1280x2600')
    ok(dir, 'call', 'openNote', JSON.stringify('Kinds.md'))
    // The note opens with the caret at its top, on a callout, whose source the caret's line shows while it has the
    // keys, which the editor before it had (decisions 611 and 615).
    ok(dir, 'eval', 'document.activeElement?.blur(); 1')
    const drawn = await until(looks, (found) => Object.keys(found).length === KINDS.length, 15_000).catch(looks)
    expect(Object.keys(drawn).sort()).toEqual([...KINDS].sort())
    for (const [type, aliases] of Object.entries(TYPES)) {
      expect([type, drawn[type]]).not.toEqual([type, drawn['my-thing']])
      for (const alias of aliases) expect([alias, drawn[alias]]).toEqual([alias, drawn[type]])
    }
    expect(drawn.faq).toContain('"?"')
  }, 60_000)
})
