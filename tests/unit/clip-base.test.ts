/**
 * A clipped page that names its own base address (PROGRESS.md decision 415). A page's `<base href>` is what its
 * browser reads its addresses against, and the clip read them against the page's own address, so a page at
 * `/blog/post` with `<base href="/">`, as single-page sites write, had its picture `assets/chart.png` clipped as
 * `/blog/assets/chart.png`, which isn't there. The bookmarklet now sends the address the page reads against, and
 * the clip reads them so.
 */
import { describe, expect, it } from 'vitest'
import { bookmarkletSource, clipToMarkdown } from '../../src/main/clipper'

const html = '<p><img src="assets/chart.png" alt="Chart"> <a href="docs/start">Start</a></p>'

describe('a clipped page that names its own base address (decision 415)', () => {
  it('has its addresses read against that base', () => {
    const markdown = clipToMarkdown({ url: 'https://x.com/blog/post', base: 'https://x.com/', html })
    expect(markdown).toContain('![Chart](https://x.com/assets/chart.png)')
    expect(markdown).toContain('[Start](https://x.com/docs/start)')
  })

  it('has them read against the page’s own address when no base is sent, as before', () => {
    const markdown = clipToMarkdown({ url: 'https://x.com/blog/post', html })
    expect(markdown).toContain('![Chart](https://x.com/blog/assets/chart.png)')
  })

  it('is sent with that base by the bookmarklet', () => {
    const script = decodeURIComponent(bookmarkletSource(1, 'token').slice('javascript:'.length))
    let posted: Record<string, unknown> = {}
    const fetch = (_address: string, request: { body: string }): Promise<unknown> => {
      posted = JSON.parse(request.body) as Record<string, unknown>
      return Promise.resolve({ json: () => ({ ok: true }) })
    }
    const body = { innerHTML: html, textContent: 'Start' }
    const document = {
      title: 'Post',
      baseURI: 'https://x.com/',
      body,
      querySelector: () => null,
      querySelectorAll: () => []
    }
    const location = { href: 'https://x.com/blog/post' }
    const window = { getSelection: () => null }
    const run = new Function('window', 'document', 'location', 'fetch', 'alert', script)
    run(window, document, location, fetch, () => {})
    expect(posted).toMatchObject({ url: 'https://x.com/blog/post', base: 'https://x.com/', html })
  })
})
