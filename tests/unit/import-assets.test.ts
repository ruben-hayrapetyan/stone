/**
 * An imported note's links to the files that came with it lead where the import put those files (PROGRESS.md
 * decision 340). A Notion page shows its picture as `![](My%20Page%20<hash>/Untitled.png)`, beside the page in
 * the export; the import put the picture in the attachments folder and left the link as it was, so it showed
 * nothing.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { relinkAssets, relinkEmbeds } from '../../src/main/import-assets'

const hash = '0123456789abcdef0123456789abcdef'
const placed = new Map([
  [`Trip ${hash}/Untitled.png`, 'Attachments/Untitled 2.png'],
  [`Trip ${hash}/plan.pdf`, 'Attachments/plan.pdf'],
  ['Shared/map.png', 'Attachments/map.png']
])

describe('an imported note’s links to its files, however written (third audit, import 6 and 8)', () => {
  const files = new Map([
    ['assets/angle two.png', 'Attachments/angle two.png'],
    ['assets/titled2.png', 'Attachments/titled2.png'],
    ['img/Screenshot (2).png', 'Attachments/Screenshot (2).png'],
    [`Budget (2024) ${hash}/chart.png`, 'Attachments/chart.png']
  ])

  it('lead where the import put them from angle brackets, keeping a title', () => {
    expect(relinkAssets('![](<assets/angle two.png>)', '', files)).toBe('![](/Attachments/angle%20two.png)')
    expect(relinkAssets('![chart](assets/titled2.png "The chart")', '', files)).toBe(
      '![chart](/Attachments/titled2.png "The chart")'
    )
  })

  it('lead where the import put them when the path holds brackets', () => {
    expect(relinkAssets('![](img/Screenshot%20(2).png)', '', files)).toBe('![](/Attachments/Screenshot%20%282%29.png)')
    expect(relinkAssets(`![](Budget%20(2024)%20${hash}/chart.png)`, '', files)).toBe('![](/Attachments/chart.png)')
  })
})

describe('an imported note’s links to its files (decision 340)', () => {
  it('lead where the import put them, from the vault’s root', () => {
    const body = `![](Trip%20${hash}/Untitled.png)\n\n[The plan](Trip%20${hash}/plan.pdf)\n`
    const relinked = '![](/Attachments/Untitled%202.png)\n\n[The plan](/Attachments/plan.pdf)\n'
    expect(relinkAssets(body, '', placed)).toBe(relinked)
  })

  it('are read from the note’s own folder in the export', () => {
    expect(relinkAssets('![Map](../Shared/map.png)', 'Pages', placed)).toBe('![Map](/Attachments/map.png)')
  })

  it('stay as written when they name no file that came, a web page, or a path that does not decode', () => {
    const body =
      '![](other.png) [Site](https://example.org/a.png) [Mail](mailto:a@b.org) ![](/Root/map.png) ![](%E0%A4%A.png)'
    expect(relinkAssets(body, '', placed)).toBe(body)
  })
})

describe('an imported note’s links, for any file that came (decision 340)', () => {
  it('lead to where it was put', () => {
    const name = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,10}[A-Za-z0-9]$/)
    fc.assert(
      fc.property(name, name, (folder, file) => {
        const from = `${folder}/${file}.png`
        const link = `![](${from.split('/').map(encodeURIComponent).join('/')})`
        const put = new Map([[from, `Attachments/${file}.png`]])
        expect(relinkAssets(link, '', put)).toBe(`![](/Attachments/${encodeURIComponent(file)}.png)`)
      })
    )
  })
})

describe('an imported note’s embeds of its files (decision 348)', () => {
  const came = new Map([
    ['Pasted.png', 'Attachments/Pasted 2.png'],
    ['a/Untitled.png', 'Attachments/Untitled.png'],
    ['b/Untitled.png', 'Attachments/Untitled 3.png'],
    ['Pages/b/Untitled.png', 'Attachments/Untitled 4.png'],
    ['Pages/Shared/map.png', 'Attachments/map.png'],
    ['Root.png', 'Root.png']
  ])

  it('show the file the import put where they named it, keeping their size and caption', () => {
    const body = '![[Pasted.png]]\n![[a/Untitled.png|300]]\n![[b/Untitled.png|A caption|300]]\n'
    expect(relinkEmbeds(body, '', came, 'Attachments')).toBe(
      '![[Attachments/Pasted 2.png]]\n![[Attachments/Untitled.png|300]]\n' +
        '![[Attachments/Untitled 3.png|A caption|300]]\n'
    )
  })

  it('find a bare name in the note’s own folder first, then anywhere in the export, as Obsidian does', () => {
    expect(relinkEmbeds('![[Untitled.png]]', 'Pages/b', came, 'Attachments')).toBe('![[Attachments/Untitled 4.png]]')
    expect(relinkEmbeds('![[Pasted.png]]', 'Pages/b', came, 'Attachments')).toBe('![[Attachments/Pasted 2.png]]')
  })

  it('read a path that starts with a dot from the note’s own folder', () => {
    expect(relinkEmbeds('![[../Shared/map.png]]', 'Pages/b', came, 'Media')).toBe('![[Attachments/map.png]]')
  })

  it('name a file at the vault’s root from the root, when the attachments folder is the root', () => {
    expect(relinkEmbeds('![[Root.png]]', '', came, 'Media')).toBe('![[/Root.png]]')
  })

  it('stay as written when Stone already reads them as the file, or they name no file that came', () => {
    const body = '![[map.png]] ![[Other.png]] ![[c/Untitled.png]] [[Pasted.png]] ![[]]'
    expect(relinkEmbeds(body, 'Pages/Shared', came, 'Attachments')).toBe(body)
  })
})

describe('an imported note’s embeds, for any file that came (decision 348)', () => {
  it('show the file where it was put', () => {
    const name = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,10}[A-Za-z0-9]$/)
    fc.assert(
      fc.property(name, name, (folder, file) => {
        const put = new Map([[`${folder}/${file}.png`, `Attachments/${file} 2.png`]])
        expect(relinkEmbeds(`![[${file}.png]]`, '', put, 'Attachments')).toBe(`![[Attachments/${file} 2.png]]`)
        const byPath = relinkEmbeds(`![[${folder}/${file}.png]]`, '', put, 'Attachments')
        expect(byPath).toBe(`![[Attachments/${file} 2.png]]`)
      })
    )
  })
})
