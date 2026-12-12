/**
 * A note with a long title in any alphabet is created, and renamed, under a name the disk can hold (PROGRESS.md
 * decision 281). A name was cut to 120 characters, but a disk holds 255 bytes, and a Chinese or Hindi character takes
 * three: on Linux a note titled with a long Chinese line, as a clipped page's title can be, could not be written, and
 * a Mac wrote a name Linux cannot hold. A cut inside an emoji left half of it, which the disk wrote as `�` while the
 * index kept the half. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-long-names-'))
  fs.writeFileSync(path.join(root, 'Short.md'), '# Short\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

const TITLE = '这是一个很长的标题'.repeat(11)

describe('a long title in any alphabet (decision 281)', () => {
  it('makes a note, keeping the whole title in its heading', async () => {
    const made = await vault.createNote('', TITLE)
    expect(made).toEqual({ relPath: `${TITLE.slice(0, 66)}.md` })
    expect(fs.readFileSync(path.join(root, `${TITLE.slice(0, 66)}.md`), 'utf8')).toBe(`# ${TITLE}\n\n`)
  })

  it('makes a note named as the disk holds it, an emoji at the cut whole or gone', async () => {
    const made = await vault.createNote('', `a${'😀'.repeat(60)}`)
    expect(made).toEqual({ relPath: `a${'😀'.repeat(49)}.md` })
    expect(fs.readdirSync(root)).toContain(`a${'😀'.repeat(49)}.md`)
  })

  it('renames a note', async () => {
    expect(await vault.renameNote('Short.md', TITLE)).toEqual({ relPath: `${TITLE.slice(0, 66)}.md` })
  })
})
