/**
 * The names in an Evernote export, read as XML reads them (PROGRESS.md decision 385). A file name knew the five
 * named entities but no number, so `Caf&#233;.png` came in so; a note's title and tags, read by a decoder of their
 * own, missed `&apos;` and numbers too, and read `&amp;lt;` twice, as `<`.
 */
import { describe, expect, it } from 'vitest'
import { enexResources } from '../../src/main/enex-media'

const named = (fileName: string): string | null =>
  enexResources(
    `<resource><data encoding="base64">aGk=</data><mime>image/png</mime>` +
      `<resource-attributes><file-name>${fileName}</file-name></resource-attributes></resource>`
  )[0].fileName

describe('a file name in an Evernote export (decision 385)', () => {
  it('reads a character written as its number', () => {
    expect(named('Caf&#233; &#x2014; R&amp;D&apos;s.png')).toBe('Café — R&D\'s.png')
  })

  it('reads each entity once', () => {
    expect(named('a &amp;lt;b&amp;gt;.png')).toBe('a &lt;b&gt;.png')
  })
})
