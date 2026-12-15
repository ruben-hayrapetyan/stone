/**
 * Typing while Stone is still busy with a vault switch, a move or a rename lands in the note it was typed in
 * (PROGRESS.md decisions 614 and 615, the fourth audit's long-sessions 3 and 4). In a large vault each takes seconds:
 * typing during a switch was saved into the new vault as a stray copy of the note, and typing during a move or a
 * rename was saved to the old path, which came back beside the moved note, and a rename left a conflict copy too.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, KEYS, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const big = `${vault}-big`
const NOTES = 3000

beforeAll(() => {
  writeVault(vault, { 'Notes/Draft.md': '# Draft\n\nWords.\n' })
  for (let i = 0; i < NOTES; i++) {
    const folder = path.join(big, `Area ${i % 10}`, `Topic ${i % 3}`)
    fs.mkdirSync(folder, { recursive: true })
    const links = `[[Note ${(i + 1) % NOTES}]] and [[Note ${(i + 7) % NOTES}]]`
    fs.writeFileSync(path.join(folder, `Note ${i}.md`), `---\ntags: [t${i % 20}]\n---\n# Note ${i}\n\n${links}.\n`)
  }
  ok(dir, 'launch', '--vault', vault)
}, 180_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(big, { recursive: true, force: true })
})

const state = () => ok(dir, 'state')
const allText = (folder: string): string[] =>
  fs
    .readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.md'))
    .filter((name) => fs.readFileSync(path.join(folder, name), 'utf8').includes('TYPED'))

/** Starts a store action without waiting for it, as a click does, so the typing comes while it is under way. */
function start(action: string, args: unknown[]): void {
  ok(dir, 'eval', `window.__stoneControl.invoke('call', [${JSON.stringify(action)}, ${JSON.stringify(args)}]); 1`)
}

async function typeAtEnd(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"newTab":true}')
  await until(() => state().activeRelPath, (open) => open === relPath, 10_000)
  ok(dir, 'click', 'css=.note[data-focused="true"] .cm-content')
  ok(dir, 'press', KEYS.docEnd)
}

describe('typing while a vault switch is under way (decision 614)', () => {
  it('is not saved into the vault being opened', async () => {
    await typeAtEnd('Notes/Draft.md')
    start('openVault', [big])
    ok(dir, 'type', 'TYPEDDURINGSWITCH ')
    await until(() => state().vaultPath, (open) => open === big, 60_000)
    expect(fs.existsSync(path.join(big, 'Notes'))).toBe(false)
    expect(allText(big)).toEqual([])
  })
})

describe('typing while a note is moved or renamed (decision 615)', () => {
  it('is saved in the moved note, and the old path does not come back', async () => {
    const from = 'Area 1/Topic 0/Note 21.md'
    await typeAtEnd(from)
    start('moveNote', [from, 'Area 1/Topic 2'])
    ok(dir, 'type', 'TYPEDDURINGMOVE ')
    const to = 'Area 1/Topic 2/Note 21.md'
    await until(() => state().activeRelPath, (open) => open === to, 30_000)
    await until(() => fs.readFileSync(path.join(big, to), 'utf8'), (text) => text.includes('TYPEDDURINGMOVE'), 10_000)
    await new Promise((done) => setTimeout(done, 1500))
    expect(fs.existsSync(path.join(big, from))).toBe(false)
    expect(allText(big).filter((name) => name.startsWith('Area'))).toEqual([to])
  })

  it('is saved in the renamed note, with no copy left under either name', async () => {
    const from = 'Area 2/Topic 1/Note 22.md'
    await typeAtEnd(from)
    start('renameNote', [from, 'Renamed 22'])
    ok(dir, 'type', 'TYPEDDURINGRENAME ')
    const to = 'Area 2/Topic 1/Renamed 22.md'
    await until(() => state().activeRelPath, (open) => open === to, 30_000)
    await until(() => fs.readFileSync(path.join(big, to), 'utf8'), (text) => text.includes('TYPEDDURINGRENAME'), 10_000)
    await new Promise((done) => setTimeout(done, 1500))
    expect(fs.existsSync(path.join(big, from))).toBe(false)
    // Either name, or a conflict copy of either; Note 1222 and the rest are other notes.
    const named = (name: string): boolean => /^(Note 22|Renamed 22)( \(.*\))?\.md$/.test(name)
    expect(fs.readdirSync(path.join(big, 'Area 2/Topic 1')).filter(named)).toEqual(['Renamed 22.md'])
    expect(JSON.stringify(ok(dir, 'state', 'toasts'))).not.toContain('changed outside Stone')
  })
})
