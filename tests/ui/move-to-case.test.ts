/**
 * Move to… says the folder a note went to as it is named (PROGRESS.md decision 590, the third audit's files-search
 * 13). On a disk that ignores case, moving to `archive` puts the note in `Archive` (decision 435), and the message said
 * "Moved to archive." A Linux disk makes a new folder `archive`, so this runs where the two can differ.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

function diskIgnoresCase(): boolean {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-case-'))
  fs.writeFileSync(path.join(dir, 'a'), '')
  const ignores = fs.existsSync(path.join(dir, 'A'))
  fs.rmSync(dir, { recursive: true, force: true })
  return ignores
}

const { dir, vault } = newSession()

describe.runIf(diskIgnoresCase())('Move to… a folder typed in another case (third audit, files-search 13)', () => {
  beforeAll(() => {
    writeVault(vault, { 'Shelf/Keep.md': '# Keep\n', 'Loose.md': '# Loose\n' })
    ok(dir, 'launch', '--vault', vault)
  }, 120_000)

  afterAll(() => {
    ctl(dir, 'quit')
  })

  const messages = (): string[] => (ok(dir, 'state', 'toasts').toasts as { message: string }[]).map((t) => t.message)

  it('says the folder as it is named', async () => {
    const row = 'css=.sidebar [data-kind="note"][data-path="Loose.md"]'
    await until(() => ok(dir, 'eval', `Boolean(document.querySelector('${row.slice(4)}'))`).value as boolean, Boolean)
    ok(dir, 'click', row, '--right')
    ok(dir, 'click', 'text=Move to…')
    ok(dir, 'type', 'shelf\n')
    await until(() => fs.existsSync(path.join(vault, 'Shelf', 'Loose.md')), Boolean, 10_000)
    const said = await until(messages, (list) => list.some((m) => m.startsWith('Moved to')), 5000)
    expect(said).toContain('Moved to Shelf.')
  })
})
