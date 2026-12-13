/**
 * An open Comments panel shows comments written outside this window (PROGRESS.md decision 472). Comments are kept in
 * the vault's `.stone/comments.json` so they travel with it, and a panel open on a note did not show one a sync or
 * another window wrote there until another note was opened.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Note.md': '# Note\n\nShip it.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const shown = (): string => String(ok(dir, 'eval', 'document.body.innerText').value)
const listed = (): { body: string; resolved: boolean }[] =>
  ok(dir, 'state', 'comments').comments as { body: string; resolved: boolean }[]
const comment = (body: string, resolved = false): object => ({
  id: `outside-${body}`,
  relPath: 'Note.md',
  anchor: 'Ship it.',
  body,
  createdAt: Date.now(),
  resolved
})
const writeComments = (comments: object[]): void => {
  fs.mkdirSync(path.join(vault, '.stone'), { recursive: true })
  fs.writeFileSync(path.join(vault, '.stone', 'comments.json'), JSON.stringify(comments, null, 2))
}

describe('the Comments panel open on a note (decision 472)', () => {
  it('shows a comment written to the vault outside this window', async () => {
    ok(dir, 'call', 'openNote', '"Note.md"')
    ok(dir, 'call', 'setSidePanel', '"comments"')
    await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (open) => open === 'Note.md')
    writeComments([comment('Arrived by sync.')])
    await until(shown, (text) => text.includes('Arrived by sync.'), 8000)
  })

  it('shows one resolved outside as resolved, and drops one removed outside', async () => {
    writeComments([comment('Arrived by sync.', true), comment('Second one.')])
    const resolvedOutside = (list: { body: string; resolved: boolean }[]): boolean =>
      list.length === 2 && list.some((each) => each.body === 'Arrived by sync.' && each.resolved)
    await until(listed, resolvedOutside, 8000)
    writeComments([comment('Second one.')])
    await until(() => listed().map((each) => each.body), (bodies) => bodies.join() === 'Second one.', 8000)
  })
})
