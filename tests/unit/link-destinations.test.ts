/**
 * A markdown link written in CommonMark's other forms counts as a link (PROGRESS.md decision 291): the path in angle
 * brackets, where a space needs no escape, `[plan](<My Plan.md>)`, as VS Code writes a path with spaces, and a link
 * with a title, `[plan](Plan.md "The plan")`. Following one opened the note, but nothing else read them: the note had
 * no backlink from it, the Links panel left the line out, and renaming the note left the link on the old name.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import fc from 'fast-check'
import { afterEach, describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { Vault } from '../../src/main/vault/store'
import { linkLines } from '../../src/shared/link-lines'
import { rewriteLinks, type RewriteContext } from '../../src/shared/link-rewrite'
import { linkDestination } from '../../src/shared/markdown-link'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const links = (content: string): string[] => parseNote('Links.md', '/v/Links.md', content, stat).meta.links
const toPlan = (name: string): boolean => name.toLowerCase() === 'my plan'

function renamed(to: string): RewriteContext {
  const paths = ['Links.md', 'My Plan.md']
  return {
    source: { before: 'Links.md', after: 'Links.md' },
    moves: new Map([['My Plan.md', to]]),
    resolve: (name) => paths.find((p) => p.replace(/\.md$/, '').toLowerCase() === name.trim().toLowerCase()) ?? null
  }
}

describe('a markdown link in angle brackets or with a title (decision 291)', () => {
  it('is read for its destination, its form and its title', () => {
    expect(linkDestination('Plan.md')).toEqual({ href: 'Plan.md', angled: false, title: '' })
    expect(linkDestination('<My Plan.md>')).toEqual({ href: 'My Plan.md', angled: true, title: '' })
    expect(linkDestination('Plan.md "The plan"')).toEqual({ href: 'Plan.md', angled: false, title: ' "The plan"' })
    expect(linkDestination("<My Plan.md#Goals>  'Goals'")).toEqual({ href: 'My Plan.md#Goals', angled: true, title: "  'Goals'" })
  })

  it('is a link in the index, so the note it names has a backlink', () => {
    expect(links('[a](<My Plan.md>)')).toEqual(['My Plan'])
    expect(links('[b](My%20Plan.md "The plan")')).toEqual(['My Plan'])
    expect(links("[c](<Work/My Plan.md#Goals> 'Goals')")).toEqual(['Work/My Plan'])
    expect(links('[d](<https://example.com/My Plan>) [e](<My picture.png>)')).toEqual([])
  })

  it('is the line the Links panel shows for it', () => {
    const note = 'Intro.\nSee [the plan](<My Plan.md>).\nAnd [again](My%20Plan.md "The plan").'
    expect(linkLines(note, toPlan)).toEqual([
      { line: 1, text: 'See [the plan](<My Plan.md>).' },
      { line: 2, text: 'And [again](My%20Plan.md "The plan").' }
    ])
  })

  it('follows its note through a rename, in the form it was written and with its title', () => {
    const to = renamed('Our Plan.md')
    expect(rewriteLinks('[a](<My Plan.md>)', to)).toBe('[a](<Our Plan.md>)')
    expect(rewriteLinks('[b](My%20Plan.md "The plan")', to)).toBe('[b](Our%20Plan.md "The plan")')
    expect(rewriteLinks("[c](<My Plan.md#Goals> 'Goals')", to)).toBe("[c](<Our Plan.md#Goals> 'Goals')")
    expect(rewriteLinks('[d](<https://example.com/My Plan.md>)', to)).toBe('[d](<https://example.com/My Plan.md>)')
  })

  it('escapes in angle brackets only what would end them', () => {
    expect(rewriteLinks('[a](<My Plan.md>)', renamed('Plan <draft>.md'))).toBe('[a](<Plan %3Cdraft%3E.md>)')
  })
})

describe('a markdown link in angle brackets, in a vault (decision 291)', () => {
  let root = ''
  afterEach(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true })
  })

  it('is a backlink, and renaming its note rewrites it', async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-link-forms-'))
    fs.writeFileSync(path.join(root, 'My Plan.md'), '# My Plan\n')
    fs.writeFileSync(path.join(root, 'Links.md'), 'See [a](<My Plan.md>) and [b](My%20Plan.md "The plan").\n')
    const vault = new Vault()
    await vault.open(root)
    expect(vault.backlinks('My Plan.md').map((note) => note.relPath)).toEqual(['Links.md'])
    await vault.renameNote('My Plan.md', 'Our Plan')
    expect(fs.readFileSync(path.join(root, 'Links.md'), 'utf8')).toBe('See [a](<Our Plan.md>) and [b](Our%20Plan.md "The plan").\n')
    await vault.close()
  })
})

describe('a markdown link in angle brackets, for any name (decision 291)', () => {
  const name = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ()]{0,12}$/).map((text) => text.trim()).filter((text) => text !== '')

  it('names the note the bare form names, with its spaces and brackets escaped', () => {
    fc.assert(
      fc.property(name, (written) => {
        const bare = written.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29')
        expect(links(`[x](<${written}.md>)`)).toEqual(links(`[x](${bare}.md)`))
      })
    )
  })
})
