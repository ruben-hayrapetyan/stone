/**
 * A film a page sets from a video host comes in as the film's address (PROGRESS.md decision 504), as a `<video>`
 * does (decision 374). A clip dropped it with the page's other iframes, most of them adverts, so a clipped talk kept
 * its words and lost the film without a trace. Other iframes are still dropped.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'
import { videoFrames } from '../../src/main/html-video'

const frame = (src: string, more = ''): string => `<iframe src="${src}"${more} allowfullscreen></iframe>`
const addressOf = (src: string): string => htmlToMarkdown(frame(src))

describe('a video host’s film in a page (decision 504)', () => {
  it('comes in as the film’s own page, on a line of its own', () => {
    const page = `<p>The talk:</p>${frame('https://www.youtube.com/embed/dQw4w9WgXcQ')}<p>After.</p>`
    expect(htmlToMarkdown(page)).toBe('The talk:\n\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ\n\nAfter.')
  })

  it('is YouTube’s, Vimeo’s, Dailymotion’s, Loom’s or TED’s', () => {
    expect([
      addressOf('https://www.youtube-nocookie.com/embed/abc_DEF-123?rel=0'),
      addressOf('https://player.vimeo.com/video/76979871'),
      addressOf('https://www.dailymotion.com/embed/video/x8abc12'),
      addressOf('https://www.loom.com/embed/0123abcd4567ef'),
      addressOf('https://embed.ted.com/talks/lang/en/ken_robinson_says_schools_kill_creativity')
    ]).toEqual([
      'https://www.youtube.com/watch?v=abc_DEF-123',
      'https://vimeo.com/76979871',
      'https://www.dailymotion.com/video/x8abc12',
      'https://www.loom.com/share/0123abcd4567ef',
      'https://www.ted.com/talks/ken_robinson_says_schools_kill_creativity'
    ])
  })

  it('keeps where it starts, an unlisted film’s key, and a playlist', () => {
    expect(addressOf('https://www.youtube.com/embed/abc?start=90&amp;rel=0')).toBe(
      'https://www.youtube.com/watch?v=abc&t=90'
    )
    expect(addressOf('https://player.vimeo.com/video/123?h=9f8e7d&amp;badge=0')).toBe('https://vimeo.com/123/9f8e7d')
    expect(addressOf('https://www.youtube.com/embed/videoseries?list=PLx_1')).toBe(
      'https://www.youtube.com/playlist?list=PLx_1'
    )
    expect(addressOf('https://www.youtube.com/embed/abc?start=soon')).toBe('https://www.youtube.com/watch?v=abc')
  })

  it('is found where a page loads it late, and from an address without its scheme', () => {
    expect(htmlToMarkdown('<iframe data-src="https://youtube.com/embed/late1" src="about:blank"></iframe>')).toBe(
      'https://www.youtube.com/watch?v=late1'
    )
    expect(addressOf('//player.vimeo.com/video/42/')).toBe('https://vimeo.com/42')
    expect(htmlToMarkdown('<iframe src="https://player.vimeo.com/video/7" />')).toBe('https://vimeo.com/7')
  })

  it('is dropped with any other frame: an advert, a host’s other page, an address that is none', () => {
    const others = [
      frame('https://ads.example.com/slot?id=1'),
      frame('https://www.youtube.com/subscribe_embed?channel=x'),
      frame('https://www.youtube.com/embed/videoseries'),
      frame('https://player.vimeo.com/video/abc'),
      frame('http://[bad'),
      '<iframe title="no address"></iframe>'
    ]
    expect(others.map((html) => htmlToMarkdown(`<p>A</p>${html}<p>B</p>`))).toEqual(others.map(() => 'A\n\nB'))
    expect(videoFrames('<p>No frames.</p>')).toBe('<p>No frames.</p>')
  })
})

describe('a YouTube film in a page, for any film (decision 504)', () => {
  it('comes in as its watch page', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z0-9_-]{11}$/), (id) => {
        expect(addressOf(`https://www.youtube.com/embed/${id}`)).toBe(`https://www.youtube.com/watch?v=${id}`)
      })
    )
  })
})
