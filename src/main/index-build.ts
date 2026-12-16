import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

/**
 * Which build of Stone is running, for the vault index kept between launches (decision 696): the version and every
 * file of main's code in `folder`, which is what reads the notes. Any change to it, a chunk included, makes another
 * build, whose kept indexes are read whole again rather than trusted.
 */
export function buildOf(folder: string, version: string): string {
  const hash = createHash('sha1').update(version)
  const code = readdirSync(folder)
    .filter((name) => name.endsWith('.js') && statSync(path.join(folder, name)).isFile())
    .sort()
  for (const name of code) hash.update(name).update(readFileSync(path.join(folder, name)))
  return hash.digest('hex').slice(0, 16)
}
