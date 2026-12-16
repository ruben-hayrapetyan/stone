import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readIndexCache, writeIndexCache } from '../../src/main/vault/index-cache-file'
import type { IndexCache } from '../../src/main/vault/index-cache'

let folder = ''

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-index-cache-'))
})

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true })
})

const cacheOf = (vaultPath: string, build = 'b1'): IndexCache => ({ build, vaultPath, notes: {}, search: '{"x":1}' })

describe('readIndexCache', () => {
  it('reads back what was written for the vault and the build', async () => {
    await writeIndexCache(folder, cacheOf('/vaults/a'))
    expect(await readIndexCache(folder, '/vaults/a', 'b1')).toEqual(cacheOf('/vaults/a'))
  })

  it('has nothing for another build of Stone, whose reading of a note may differ', async () => {
    await writeIndexCache(folder, cacheOf('/vaults/a'))
    expect(await readIndexCache(folder, '/vaults/a', 'b2')).toBeNull()
  })

  it('keeps each vault apart, and has nothing for a vault never written', async () => {
    await writeIndexCache(folder, cacheOf('/vaults/a'))
    await writeIndexCache(folder, cacheOf('/vaults/b'))
    expect((await readIndexCache(folder, '/vaults/b', 'b1'))?.vaultPath).toBe('/vaults/b')
    expect(await readIndexCache(folder, '/vaults/c', 'b1')).toBeNull()
    expect(await readIndexCache(path.join(folder, 'none'), '/vaults/a', 'b1')).toBeNull()
  })

  it('has nothing for a file cut short or not written by Stone', async () => {
    await writeIndexCache(folder, cacheOf('/vaults/a'))
    const [name] = fs.readdirSync(folder)
    fs.writeFileSync(path.join(folder, name), '{"build": "b1", "vaultPath": "/vau')
    expect(await readIndexCache(folder, '/vaults/a', 'b1')).toBeNull()
    fs.writeFileSync(path.join(folder, name), '[1, 2]')
    expect(await readIndexCache(folder, '/vaults/a', 'b1')).toBeNull()
  })
})

describe('writeIndexCache', () => {
  it('replaces a vault’s file whole, leaving no half-written file behind', async () => {
    await writeIndexCache(folder, cacheOf('/vaults/a'))
    await writeIndexCache(folder, { ...cacheOf('/vaults/a'), search: '{"y":2}' })
    expect(fs.readdirSync(folder)).toHaveLength(1)
    expect((await readIndexCache(folder, '/vaults/a', 'b1'))?.search).toBe('{"y":2}')
  })

  it('keeps the files of the eight vaults written last', async () => {
    const before = new Set<string>()
    for (let n = 0; n < 10; n++) {
      await writeIndexCache(folder, cacheOf(`/vaults/${n}`))
      const written = fs.readdirSync(folder).find((name) => !before.has(name))!
      before.add(written)
      // Written in order, a second apart, as vaults opened one after another are.
      fs.utimesSync(path.join(folder, written), n, n)
    }
    expect(fs.readdirSync(folder)).toHaveLength(8)
    expect(await readIndexCache(folder, '/vaults/0', 'b1')).toBeNull()
    expect(await readIndexCache(folder, '/vaults/1', 'b1')).toBeNull()
    expect(await readIndexCache(folder, '/vaults/9', 'b1')).not.toBeNull()
  })
})
