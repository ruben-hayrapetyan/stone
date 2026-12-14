/**
 * A note or folder renamed by its case alone is listed once, by its new name (PROGRESS.md decision 434). On a disk
 * that ignores case, as a Mac's does, the old name still reads the renamed file, so when the watcher reported the
 * old name the vault took it in again: `Chores.md` and `chores.md` were listed side by side, and trashing the ghost
 * trashed the note. A Linux disk keeps the two names apart, so this runs where the slip can happen. A temporary
 * vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

function diskIgnoresCase(): boolean {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-case-'))
  fs.writeFileSync(path.join(dir, 'a'), '')
  const ignores = fs.existsSync(path.join(dir, 'A'))
  fs.rmSync(dir, { recursive: true, force: true })
  return ignores
}

let root: string
let vault: Vault

/** What the watcher does when it reports a note's path: read it in again. */
const reported = (relPath: string): Promise<void> =>
  (vault as unknown as { reloadFile(absPath: string): Promise<void> }).reloadFile(path.join(root, relPath))

const listed = (): string[] => vault.listNotes().map((note) => note.relPath).sort()

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-case-renames-'))
  vault = new Vault()
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe.runIf(diskIgnoresCase())('a rename by case alone, on a disk that ignores case (decision 434)', () => {
  it('lists the note once, by its new name, when its old name is reported', async () => {
    fs.writeFileSync(path.join(root, 'Chores.md'), '# Chores\n')
    await vault.open(root)
    await vault.renameNote('Chores.md', 'chores')
    await reported('Chores.md')
    expect(listed()).toEqual(['chores.md'])
  })

  it('lists a renamed folder’s notes once, under its new name, when their old paths are reported', async () => {
    fs.mkdirSync(path.join(root, 'People'))
    fs.writeFileSync(path.join(root, 'People', 'Bob.md'), '# Bob\n')
    await vault.open(root)
    await vault.renameFolder('People', 'people')
    await reported('People/Bob.md')
    expect(listed()).toEqual(['people/Bob.md'])
  })

  // A folder renamed by case outside Stone, in Finder or a shell, is reported by its notes' new paths alone, and
  // they stayed listed under the old ones too, a ghost of each that trashing would have taken the note with (449).
  it('lists a folder’s notes once when it is renamed by case outside Stone, by their new paths', async () => {
    fs.mkdirSync(path.join(root, 'trips'))
    fs.writeFileSync(path.join(root, 'trips', 'Keep.md'), '# Keep\n')
    fs.writeFileSync(path.join(root, 'trips', 'Rome.md'), '# Rome\n')
    await vault.open(root)
    const removed: string[] = []
    vault.on('vault-event', (event: { type: string; relPath?: string }) => {
      if (event.type === 'note-removed' && event.relPath) removed.push(event.relPath)
    })
    fs.renameSync(path.join(root, 'trips'), path.join(root, 'Trips'))
    await reported('Trips/Keep.md')
    await reported('Trips/Rome.md')
    expect(listed()).toEqual(['Trips/Keep.md', 'Trips/Rome.md'])
    expect(removed.sort()).toEqual(['trips/Keep.md', 'trips/Rome.md'])
  })

  // A note renamed outside Stone is the same file under a new name, and an open one said it was deleted; the event
  // now says where it went, for its tab to follow as it follows a rename in Stone (decision 450).
  it('says where a note went when it or its folder is renamed by case outside Stone', async () => {
    fs.writeFileSync(path.join(root, 'Chores.md'), '# Chores\n')
    fs.mkdirSync(path.join(root, 'trips'))
    fs.writeFileSync(path.join(root, 'trips', 'Rome.md'), '# Rome\n')
    await vault.open(root)
    const removed: unknown[] = []
    vault.on('vault-event', (event: { type: string }) => {
      if (event.type === 'note-removed') removed.push(event)
    })
    fs.renameSync(path.join(root, 'Chores.md'), path.join(root, 'chores.md'))
    fs.renameSync(path.join(root, 'trips'), path.join(root, 'Trips'))
    await reported('Chores.md')
    await reported('Trips/Rome.md')
    expect(removed).toEqual([
      { type: 'note-removed', relPath: 'Chores.md', to: 'chores.md' },
      { type: 'note-removed', relPath: 'trips/Rome.md', to: 'Trips/Rome.md' }
    ])
  })

  it('still takes in a note reported by the name the disk gives it', async () => {
    await vault.open(root)
    fs.writeFileSync(path.join(root, 'New.md'), '# New\n')
    await reported('New.md')
    expect(listed()).toEqual(['New.md'])
  })
})

/**
 * A folder named in another case is the same folder there (decision 435). A note moved or made in it took the case
 * typed, so its tab pointed at a path the vault didn't list, and once 434 left such paths out, saving the note said
 * it was deleted on disk.
 */
describe.runIf(diskIgnoresCase())('a folder named in another case, on a disk that ignores case (decision 435)', () => {
  beforeEach(() => {
    fs.mkdirSync(path.join(root, 'Work'))
  })

  it('takes a note moved into it by the folder’s own spelling', async () => {
    fs.writeFileSync(path.join(root, 'Tags.md'), '# Tags\n')
    await vault.open(root)
    expect(await vault.moveNote('Tags.md', 'work')).toEqual({ relPath: 'Work/Tags.md' })
    expect(listed()).toEqual(['Work/Tags.md'])
  })

  // The refusal named the moved note's spelling, "Ideas.md", beside a note spelt `ideas.md` (decision 590).
  it('refuses a note whose name is there in another case, naming the one there as it is spelt', async () => {
    fs.writeFileSync(path.join(root, 'Work', 'ideas.md'), '# ideas\n')
    fs.writeFileSync(path.join(root, 'Ideas.md'), '# Ideas\n')
    await vault.open(root)
    expect(await vault.moveNote('Ideas.md', 'work')).toEqual({ error: '"ideas.md" already exists there.' })
  })

  it('takes a note made in it by the folder’s own spelling', async () => {
    await vault.open(root)
    expect(await vault.createNote('work', 'Plan')).toEqual({ relPath: 'Work/Plan.md' })
    expect(listed()).toEqual(['Work/Plan.md'])
  })

  // A task added to the inbox took the list for a new one when the inbox's setting and its folder differed in case,
  // and wrote a fresh `# Tasks` over the list's tasks (decision 436).
  it('adds a task to the task list there, keeping the tasks it held', async () => {
    fs.writeFileSync(path.join(root, 'Work', 'Tasks.md'), '# Tasks\n\n- [ ] Earlier task\n')
    await vault.open(root)
    const added = await vault.appendTask('work', '- [ ] New task')
    expect(fs.readFileSync(path.join(root, 'Work', 'Tasks.md'), 'utf8')).toBe(
      '# Tasks\n\n- [ ] Earlier task\n- [ ] New task\n'
    )
    expect(added).toEqual({ relPath: 'Work/Tasks.md' })
    expect(listed()).toEqual(['Work/Tasks.md'])
  })

  // A picture pasted into a note was linked by the attachments setting's case, a folder no case-sensitive disk has,
  // so the note's picture broke once synced to Linux, pushed to Git or published (decision 437).
  it('links a picture saved there by the folder’s own spelling', async () => {
    await vault.open(root)
    const saved = await vault.saveAttachment('work', new Uint8Array([137, 80, 78, 71]), 'shot.png')
    expect('relPath' in saved ? saved.relPath : saved.error).toMatch(/^Work\/shot .*\.png$/)
    expect('markdown' in saved ? saved.markdown : '').toMatch(/^!\[shot\.png\]\(\/Work\/shot%20.*\.png\)$/)
  })

  // Templates were listed by the setting's spelling, so a vault's `templates` folder under the default `Templates`
  // offered none on a Mac, though the folder was found for everything else (decision 442).
  it('lists the templates in it', async () => {
    fs.writeFileSync(path.join(root, 'Work', 'Meeting.md'), '# Meeting\n')
    await vault.open(root)
    expect((await vault.templates('work')).map((note) => note.relPath)).toEqual(['Work/Meeting.md'])
  })

  // A note restored from the trash into its folder, since renamed by case alone, was said to be back under the
  // folder's old spelling, a folder no case-sensitive disk has (decision 443).
  it('gives back a note restored into it by the folder’s own spelling', async () => {
    fs.mkdirSync(path.join(root, 'Trips'))
    fs.writeFileSync(path.join(root, 'Trips', 'Rome.md'), '# Rome\n')
    await vault.open(root)
    const { trashed } = await vault.deleteNote('Trips/Rome.md')
    await vault.renameFolder('Trips', 'trips')
    expect(await vault.restore(trashed ?? '', '')).toEqual({ relPath: 'trips/Rome.md' })
    expect(listed()).toEqual(['trips/Rome.md'])
  })

  it('does not report a listed note gone when it is saved through another case of its path', async () => {
    fs.writeFileSync(path.join(root, 'Work', 'Tags.md'), '# Tags\n')
    await vault.open(root)
    const removed: string[] = []
    vault.on('vault-event', (event: { type: string; relPath?: string }) => {
      if (event.type === 'note-removed' && event.relPath) removed.push(event.relPath)
    })
    await reported('work/Tags.md')
    expect(removed).toEqual([])
    expect(listed()).toEqual(['Work/Tags.md'])
  })
})
