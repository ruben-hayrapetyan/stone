/**
 * An imported note's links to the files that came with it lead where the import put those files (PROGRESS.md
 * decision 340). A Notion page shows its picture as `![](My%20Page%20<hash>/Untitled.png)`, beside the page in
 * the export; the import put the picture in the attachments folder and left the link as it was, so it showed
 * nothing.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { relinkAssets } from '../../src/main/import-assets'

const hash = '0123456789abcdef0123456789abcdef'
const placed = new Map([
  [`Trip ${hash}/Untitled.png`, 'Attachments/Untitled 2.png'],
  [`Trip ${hash}/plan.pdf`, 'Attachments/plan.pdf'],
  ['Shared/map.png', 'Attachments/map.png']
])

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
