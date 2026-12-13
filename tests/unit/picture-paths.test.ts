/**
 * A markdown picture's path without a leading slash is read from the note's own folder, as CommonMark and Obsidian
 * read it, and then from the vault's root (PROGRESS.md decision 484). `![](../Images/pic.png)` in `Notes/Trip.md`
 * was read from the root, where it climbed out of the vault and was refused, while a markdown link to a note was
 * read from the note's folder. Stone's own pastes are written from the root, `![](/Attachments/pic.png)`.
 */
import fc from 'fast-check'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'
import { assetPlace, parseEmbed, resolveAssetUrl, vaultFileUrl } from '../../src/shared/attachments'
import { markdownToHtml } from '../../src/shared/markdown-html'

describe('assetPlace, where a markdown picture is looked for (decision 484)', () => {
  it('reads a path that climbs from the note’s folder', () => {
    expect(assetPlace('../Images/pic.png', 'Attachments', 'Notes')).toEqual({
      path: 'Images/pic.png',
      byName: false,
      orElse: null
    })
  })

  it('reads a path beside the note first, and from the vault’s root after', () => {
    expect(assetPlace('img/a.png', 'Attachments', 'Notes/Trips')).toEqual({
      path: 'Notes/Trips/img/a.png',
      byName: false,
      orElse: 'img/a.png'
    })
    expect(assetPlace('Attachments/my%20pic.png', 'Attachments', 'Notes').orElse).toBe('Attachments/my pic.png')
  })

  it('reads a path from the root when it starts with a slash, or the note is at the root', () => {
    const fromRoot = { path: 'Pics/a.png', byName: false, orElse: null }
    expect(assetPlace('/Pics/a.png', 'Attachments', 'Notes')).toEqual(fromRoot)
    expect(assetPlace('img/a.png', 'Attachments', '')).toEqual({ path: 'img/a.png', byName: false, orElse: null })
  })

  it('looks for a name alone as before: in the attachments folder, then anywhere (decision 370)', () => {
    expect(assetPlace('pic.png', 'Attachments', 'Notes')).toEqual({
      path: 'Attachments/pic.png',
      byName: true,
      orElse: null
    })
  })

  it('reads a wikilink embed’s path from the root, as Obsidian does', () => {
    expect(assetPlace('img/a.png', 'Attachments', null)).toEqual({ path: 'img/a.png', byName: false, orElse: null })
  })

  it('leaves a path that climbs out of the vault from the note as written, to be refused', () => {
    expect(assetPlace('../../Out/a.png', 'Attachments', 'Notes').path).toBe('../../Out/a.png')
  })
})

describe('the address of a picture looked for in two places (decision 484)', () => {
  it('carries the second place', () => {
    const twice = 'stone-file://vault/Notes/img/a.png?or=img%2Fa.png'
    expect(vaultFileUrl('Notes/img/a.png', false, 'img/a.png')).toBe(twice)
    expect(resolveAssetUrl(parseEmbed('img/a.png', undefined, 'Notes'), 'Attachments')).toBe(
      'stone-file://vault/Notes/img/a.png?or=img%2Fa.png'
    )
  })

  it('is as before for a picture looked for in one', () => {
    expect(vaultFileUrl('Pics/a.png', false, null)).toBe('stone-file://vault/Pics/a.png')
    expect(resolveAssetUrl(parseEmbed('pic.png'), 'A')).toBe('stone-file://vault/A/pic.png?by-name')
  })
})

describe('a markdown picture in a page rendered from a note in a folder (decision 484)', () => {
  it('is asked for beside the note, and a wikilink embed from the root', () => {
    const asked: unknown[] = []
    markdownToHtml('![p](../Images/pic.png)\n\n![b](img/b.png)\n\n![[img/c.png]]\n', {
      notePath: 'Notes/Trip.md',
      resolveUrl: (place) => {
        asked.push(place)
        return place.path
      }
    })
    expect(asked).toEqual([
      { path: 'Images/pic.png', byName: false, orElse: null },
      { path: 'Notes/img/b.png', byName: false, orElse: 'img/b.png' },
      { path: 'img/c.png', byName: false, orElse: null }
    ])
  })
})

describe('assetPlace, for any picture beside a note', () => {
  it('is the note’s folder joined to the path, with the path itself to fall back on', () => {
    const segment = fc.stringMatching(/^[a-z]{1,6}$/)
    fc.assert(
      fc.property(fc.array(segment, { minLength: 1, maxLength: 3 }), segment, (folders, name) => {
        const from = folders.join('/')
        expect(assetPlace(`img/${name}.png`, 'Attachments', from)).toEqual({
          path: `${from}/img/${name}.png`,
          byName: false,
          orElse: `img/${name}.png`
        })
      })
    )
  })
})

describe('the vault’s lookup of a picture looked for in two places (decision 484)', () => {
  it('takes the first place when it holds the file, and the second when it does not', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-picture-paths-'))
    fs.mkdirSync(path.join(root, 'Notes', 'img'), { recursive: true })
    fs.writeFileSync(path.join(root, 'Notes', 'img', 'a.png'), 'beside')
    const vault = new Vault()
    await vault.open(root)
    try {
      const beside = { path: 'Notes/img/a.png', byName: false, orElse: 'img/a.png' }
      const rooted = { path: 'Notes/Attachments/b.png', byName: false, orElse: 'Attachments/b.png' }
      expect(await vault.embeddedFile(beside, 'Attachments')).toBe('Notes/img/a.png')
      expect(await vault.embeddedFile(rooted, 'Attachments')).toBe('Attachments/b.png')
    } finally {
      await vault.close()
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})
