/**
 * Renaming from the title checks the name as the tree's rename box does
 * (PROGRESS.md decision 190). The title passed what was typed straight to the
 * rename, and main made it fit: `Q3/Q4: plans?` became `Q3Q4 plans` and the
 * name of another note became `case 2`, so a note arrived under a name no one
 * typed, which decision 119 had ended for every other name box.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Plans/Slashy.md': '# Slashy\n\nbody\n', 'Plans/Case.md': 'Case text.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const title = (): string => evalIn("document.querySelector('.note[data-focused=\"true\"] .note__title').value")
const alertText = (): string => evalIn("document.querySelector('.note[data-focused=\"true\"] .note__title-error')?.textContent ?? ''")
const titleFocused = (): boolean => evalIn("document.activeElement?.classList.contains('note__title') ?? false")
const inPlans = (): string[] => fs.readdirSync(path.join(vault, 'Plans')).sort()
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

const typeTitle = (text: string): void => {
  ok(dir, 'click', 'css=.note[data-focused="true"] .note__title')
  ok(dir, 'press', 'Mod+a')
  ok(dir, 'type', text)
}

describe('renaming from the title (decision 190)', () => {
  it('refuses a name a file can’t hold, says why, and keeps asking', async () => {
    ok(dir, 'call', 'openNote', '"Plans/Slashy.md"', '{"keep":true}')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Plans/Slashy.md')
    typeTitle('Q3/Q4: plans?')
    ok(dir, 'press', 'Enter')
    await until(alertText, (text) => text !== '')
    expect(alertText()).toBe('A name can’t contain / or \\.')
    await pause(800)
    expect(inPlans()).toEqual(['Case.md', 'Slashy.md'])
    expect(title()).toBe('Q3/Q4: plans?')
    expect(titleFocused()).toBe(true)
    ok(dir, 'press', 'Escape')
    await until(title, (name) => name === 'Slashy')
    expect(alertText()).toBe('')
  })

  it('refuses the name of another note in its folder', async () => {
    typeTitle('case')
    ok(dir, 'press', 'Enter')
    await until(alertText, (text) => text !== '')
    expect(alertText()).toBe('There’s already a note called “Case” here.')
    await pause(800)
    expect(inPlans()).toEqual(['Case.md', 'Slashy.md'])
    ok(dir, 'press', 'Escape')
    await until(title, (name) => name === 'Slashy')
  })

  it('drops a bad name when focus leaves the title', async () => {
    typeTitle('a:b')
    await until(alertText, (text) => text !== '')
    ok(dir, 'run', 'focus-note')
    await until(title, (name) => name === 'Slashy')
    await pause(800)
    expect(inPlans()).toEqual(['Case.md', 'Slashy.md'])
    expect(alertText()).toBe('')
  })

  it('still renames to its own name in other letter case', async () => {
    typeTitle('slashy')
    expect(alertText()).toBe('')
    ok(dir, 'press', 'Enter')
    await until(inPlans, (names) => names.includes('slashy.md'), 10_000)
    expect(inPlans()).toEqual(['Case.md', 'slashy.md'])
  })
})
