/**
 * A film or a sound in HTML taken in by the clipper or an import (PROGRESS.md decision 374). Its tags were stripped
 * and the words inside it kept, which are there for a browser that cannot play it, so a clip read "Your browser
 * does not support the video tag." where the film had been, and nothing led to the film.
 */
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

const fromPage = (address: string): string => new URL(address, 'https://x.com/post/').href

describe('a film or a sound taken from HTML (decision 374)', () => {
  it('comes in as its address on a line of its own, without the words for a browser that cannot play it', () => {
    const html = '<p>Watch:</p><video src="clip.mp4" controls>Your browser does not support the video tag.</video>'
    expect(htmlToMarkdown(html, { rewriteUrl: fromPage })).toBe('Watch:\n\nhttps://x.com/post/clip.mp4')
  })

  it('takes its first source when it names none itself', () => {
    const html = '<audio controls><source src="/a.ogg" type="audio/ogg"><source src="/a.mp3">No sound.</audio> after'
    expect(htmlToMarkdown(html, { rewriteUrl: fromPage })).toBe('https://x.com/a.ogg\n\nafter')
  })

  it('reads its address whole, with spaces and entities in it', () => {
    expect(htmlToMarkdown('<VIDEO data-src="x" SRC="My Clip.mp4?a=1&amp;b=2"></VIDEO>')).toBe(
      'My%20Clip.mp4?a=1&b=2'
    )
  })

  it('leaves nothing when it names no address', () => {
    expect(htmlToMarkdown('<video poster="p.png">Not supported.</video><p>Next</p>')).toBe('Next')
  })
})
