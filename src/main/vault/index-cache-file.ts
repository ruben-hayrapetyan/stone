import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { IndexCache } from './index-cache'

/** How many vaults' indexes are kept: a vault not opened for that long is read whole again, as before. */
const VAULTS_KEPT = 8

function fileFor(folder: string, vaultPath: string): string {
  return path.join(folder, `${crypto.createHash('sha1').update(vaultPath).digest('hex').slice(0, 16)}.json`)
}

/** The index kept for the vault by this build, or null when there is none it can trust. */
export async function readIndexCache(folder: string, vaultPath: string, build: string): Promise<IndexCache | null> {
  try {
    const kept = JSON.parse(await fs.readFile(fileFor(folder, vaultPath), 'utf8')) as Partial<IndexCache> | null
    const whole = kept?.build === build && kept.vaultPath === vaultPath && kept.notes && typeof kept.search === 'string'
    return whole ? (kept as IndexCache) : null
  } catch {
    return null
  }
}

/**
 * Keeps the vault's index, written whole or not at all, and lets go of the files of vaults not opened lately. Two
 * windows on one vault may write at once, so each writes under a name of its own before taking the file's.
 */
export async function writeIndexCache(folder: string, cache: IndexCache): Promise<void> {
  await fs.mkdir(folder, { recursive: true })
  const file = fileFor(folder, cache.vaultPath)
  const draft = `${file}.${crypto.randomUUID()}.tmp`
  await fs.writeFile(draft, JSON.stringify(cache), 'utf8')
  await fs.rename(draft, file)
  const names = (await fs.readdir(folder)).filter((name) => name.endsWith('.json'))
  const written = await Promise.all(
    names.map(async (name) => ({ name, at: (await fs.stat(path.join(folder, name)).catch(() => null))?.mtimeMs ?? 0 }))
  )
  const old = written.sort((a, b) => b.at - a.at).slice(VAULTS_KEPT)
  await Promise.all(old.map(({ name }) => fs.rm(path.join(folder, name), { force: true })))
}
