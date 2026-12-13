/**
 * The library's documents and folders, and the templates offered for a new note, are listed as the tree orders
 * names: numbers by their value, `Lecture 2` before `Lecture 10` (PROGRESS.md decision 331). They were compared
 * letter by letter, so a course's lectures read 1, 10, 11, then 2.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildDocTree } from '../../src/renderer/src/lib/doc-tree'
import { Vault } from '../../src/main/vault/store'
import type { LibraryDoc } from '../../src/shared/types'

const doc = (name: string, folderPath = ''): LibraryDoc => {
  const where = `${folderPath}/${name}`
  return { id: where, path: `/lib${where}`, name, kind: 'pdf', folderId: 'lib', folderPath } as LibraryDoc
}

describe('the library’s documents and folders (decision 331)', () => {
  it('come with their numbers in counting order', () => {
    const tree = buildDocTree([doc('Lecture 10.pdf'), doc('Lecture 2.pdf'), doc('Lecture 1.pdf')], 'lib')
    expect(tree.docs.map((d) => d.name)).toEqual(['Lecture 1.pdf', 'Lecture 2.pdf', 'Lecture 10.pdf'])
  })

  it('nest under their folders, each folder in counting order', () => {
    const tree = buildDocTree([doc('a.pdf', 'Week 10'), doc('b.pdf', 'Week 2'), doc('c.pdf', 'Week 2/Extra')], 'lib')
    expect(tree.folders.map((f) => [f.name, f.path])).toEqual([['Week 2', 'lib/Week 2'], ['Week 10', 'lib/Week 10']])
    expect(tree.folders[0].docs.map((d) => d.name)).toEqual(['b.pdf'])
    const inner = tree.folders[0].folders.map((f) => [f.name, f.path, f.docs.length])
    expect(inner).toEqual([['Extra', 'lib/Week 2/Extra', 1]])
  })
})

describe('the library’s documents, for any numbers (decision 331)', () => {
  it('follow the numbers’ values', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.nat(500), { maxLength: 8 }), (numbers) => {
        const tree = buildDocTree(numbers.map((n) => doc(`Part ${n}.pdf`)), 'lib')
        expect(tree.docs.map((d) => d.name)).toEqual([...numbers].sort((a, b) => a - b).map((n) => `Part ${n}.pdf`))
      })
    )
  })
})

describe('the templates offered for a new note (decision 331)', () => {
  let root = ''

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-template-order-'))
    fs.mkdirSync(path.join(root, 'Templates'))
    for (const n of [10, 2, 1]) fs.writeFileSync(path.join(root, 'Templates', `Week ${n}.md`), `# Week ${n}\n`)
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('come with their numbers in counting order', async () => {
    const vault = new Vault()
    await vault.open(root)
    expect((await vault.templates('Templates')).map((t) => t.title)).toEqual(['Week 1', 'Week 2', 'Week 10'])
  })
})
