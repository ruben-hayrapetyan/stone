import fc from 'fast-check'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-folders-'))
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

/** Every file under the vault, ignoring Stone's own folder. */
function files(): string[] {
  return (fs.readdirSync(root, { recursive: true }) as string[])
    .map(String)
    .filter((rel) => !rel.startsWith('.stone') && fs.statSync(path.join(root, rel)).isFile())
}

describe('creating a folder', () => {
  it('makes the folder and nothing else', async () => {
    expect(await vault.createFolder('Clients')).toEqual({ relPath: 'Clients' })
    expect(fs.statSync(path.join(root, 'Clients')).isDirectory()).toBe(true)
    expect(files()).toEqual([])
  })

  it('makes each missing folder of a nested path, still writing no file', async () => {
    expect(await vault.createFolder('a/b')).toEqual({ relPath: 'a/b' })
    expect(fs.statSync(path.join(root, 'a/b')).isDirectory()).toBe(true)
    expect(files()).toEqual([])
  })

  it('refuses a folder that already exists, and a name with nothing usable in it', async () => {
    await vault.createFolder('Clients')
    expect(await vault.createFolder('Clients')).toEqual({ error: 'A folder with that name already exists.' })
    expect(await vault.createFolder('///')).toEqual({ error: 'That name cannot be used for a folder.' })
  })
})

describe('creating folders, for any nested names', () => {
  it('never writes a file', async () => {
    const segment = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,7}$/).map((s) => s.trim()).filter(Boolean)
    await fc.assert(
      fc.asyncProperty(fc.array(fc.array(segment, { minLength: 1, maxLength: 3 }), { minLength: 1, maxLength: 4 }), async (paths) => {
        for (const segments of paths) await vault.createFolder(segments.join('/'))
        expect(files()).toEqual([])
      }),
      { numRuns: 25 }
    )
  })
})
