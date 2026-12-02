import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { isTextFile, skipFolder } from '../../src/shared/text-files'

describe('isTextFile', () => {
  it('takes code, data and plain text, whatever the case of the extension', () => {
    for (const name of ['a.py', 'b.JSON', 'c.csv', 'd.txt', 'e.ts', 'f.yaml', 'g.toml', 'h.sh', 'Dir/i.java', 'j.sql']) {
      expect(isTextFile(name)).toBe(true)
    }
  })

  it('leaves notes, documents, pictures and files with no extension to the rest of Stone', () => {
    for (const name of ['a.md', 'b.pdf', 'c.png', 'Makefile', '.txt', 'd.canvas']) {
      expect(isTextFile(name)).toBe(false)
    }
  })
})

describe('skipFolder', () => {
  it('skips hidden folders, dependencies and Stone’s own', () => {
    for (const folder of ['.git', '.stone', 'node_modules', '__pycache__', '.venv', 'venv', '.trash']) expect(skipFolder(folder)).toBe(true)
    expect(skipFolder('src')).toBe(false)
  })
})

describe('isTextFile, for any name', () => {
  it('never takes a markdown note', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z0-9 /_-]{1,12}$/), (name) => {
        expect(isTextFile(`${name}.md`)).toBe(false)
      })
    )
  })
})
