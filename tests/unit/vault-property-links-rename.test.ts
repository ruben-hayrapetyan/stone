/**
 * A link in a note's properties follows the note it names when that note is renamed or moved (PROGRESS.md decision
 * 440). A rename reads only the notes that link to the renamed one, and it looked for them among the links in a
 * note's text, so a note that named Anna only in a property, `people: ["[[Anna Lee]]"]`, was never read: its relation
 * pointed at nothing after the rename, though a link in the same note's text would have carried the property along. A
 * temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

const PROPERTIES = [
  '---',
  'related: "[[Anna Lee]]"',
  'people:',
  '  - "[[Anna Lee|Anna]]"',
  '  - "[[Bob]]"',
  'owner: [[people/Anna Lee]]',
  '---',
  '# Meeting',
  ''
].join('\n')

const read = (relPath: string): string => fs.readFileSync(path.join(root, ...relPath.split('/')), 'utf8')
const relationsFrom = (relPath: string): string[] =>
  vault
    .relations()
    .filter((edge) => edge.from === relPath)
    .map((edge) => `${edge.property} -> ${edge.to}`)

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-property-links-'))
  fs.mkdirSync(path.join(root, 'people'))
  fs.writeFileSync(path.join(root, 'people', 'Anna Lee.md'), '# Anna Lee\n')
  fs.writeFileSync(path.join(root, 'Bob.md'), '# Bob\n')
  fs.writeFileSync(path.join(root, 'Meeting.md'), PROPERTIES)
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('links in properties, when the note they name is renamed or moved (decision 440)', () => {
  it('follow a rename, in every form a property writes them', async () => {
    await vault.renameNote('people/Anna Lee.md', 'Anna Smith')
    expect(read('Meeting.md')).toBe(PROPERTIES.replace(/Anna Lee/g, 'Anna Smith'))
    expect(relationsFrom('Meeting.md')).toEqual([
      'related -> people/Anna Smith.md',
      'people -> people/Anna Smith.md',
      'people -> Bob.md',
      'owner -> people/Anna Smith.md'
    ])
  })

  it('follow a folder renamed around the note, where they name it by path', async () => {
    await vault.renameFolder('people', 'team')
    expect(read('Meeting.md')).toBe(PROPERTIES.replace('[[people/Anna Lee]]', '[[team/Anna Lee]]'))
  })
})
