import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bareAddress, trimWebAddress } from '../../src/shared/autolink'

describe('trimWebAddress', () => {
  it('leaves the full stop or comma that ends a sentence out of the address', () => {
    expect(trimWebAddress('https://x.org.')).toBe('https://x.org')
    expect(trimWebAddress('https://x.org/a,')).toBe('https://x.org/a')
  })

  it('drops every kind of trailing punctuation, however many', () => {
    expect(trimWebAddress('https://x.org/a?!')).toBe('https://x.org/a')
    expect(trimWebAddress('https://x.org/a.,;:')).toBe('https://x.org/a')
    expect(trimWebAddress('https://x.org/a*_~')).toBe('https://x.org/a')
  })

  it('drops a closing quote', () => {
    expect(trimWebAddress('https://x.org/a"')).toBe('https://x.org/a')
    expect(trimWebAddress("https://x.org/a'.")).toBe('https://x.org/a')
  })

  it('keeps punctuation inside the address', () => {
    expect(trimWebAddress('https://x.org/a.b,c?d=e&f=g#h:i')).toBe('https://x.org/a.b,c?d=e&f=g#h:i')
  })

  it('keeps a closing bracket that closes one in the address, as in a Wikipedia page', () => {
    expect(trimWebAddress('https://en.wikipedia.org/wiki/Foo_(bar)')).toBe('https://en.wikipedia.org/wiki/Foo_(bar)')
  })

  it('drops a closing bracket that closes the text around the address', () => {
    expect(trimWebAddress('https://x.org/a)')).toBe('https://x.org/a')
    expect(trimWebAddress('https://x.org/(a)).')).toBe('https://x.org/(a)')
    expect(trimWebAddress('https://x.org/a).')).toBe('https://x.org/a')
  })

  it('drops an entity at the end as a whole, as in escaped HTML', () => {
    expect(trimWebAddress('https://x.org/?a=1&amp;')).toBe('https://x.org/?a=1')
    expect(trimWebAddress('https://x.org/?a=1&amp;b=2')).toBe('https://x.org/?a=1&amp;b=2')
  })

  it('leaves an address with nothing to drop as it is', () => {
    expect(trimWebAddress('https://x.org/a/b')).toBe('https://x.org/a/b')
  })
})

describe('bareAddress', () => {
  it('gives the trimmed address', () => {
    expect(bareAddress('https://x.org/a.')).toBe('https://x.org/a')
    expect(bareAddress('HTTP://X.ORG')).toBe('HTTP://X.ORG')
  })

  it('gives nothing when only the scheme is left', () => {
    expect(bareAddress('https://')).toBeNull()
    expect(bareAddress('https://.')).toBeNull()
    expect(bareAddress('http://),')).toBeNull()
  })
})

describe('trimWebAddress, for any address and anything after it', () => {
  const pathPart = fc.constantFrom('a', 'b1', '.', ',', '?', '=', '&', '(', ')', '(x)', '_', '-', '/', '#', ':')
  const address = fc.array(pathPart, { maxLength: 8 }).map((parts) => `https://x.org/${parts.join('')}`)
  const tail = fc.array(fc.constantFrom('.', ',', ';', ':', '!', '?', ')', '"', "'", '*', '_', '~', '&amp;'), { maxLength: 4 }).map((p) => p.join(''))

  it('gives a start of what it was given, ends in no punctuation, and trimming again changes nothing', () => {
    fc.assert(
      fc.property(address, tail, (url, after) => {
        const kept = trimWebAddress(url + after)
        expect((url + after).startsWith(kept)).toBe(true)
        expect(kept).not.toMatch(/[?!.,:;*_~'"]$/)
        expect(trimWebAddress(kept)).toBe(kept)
        if (kept.endsWith(')')) {
          expect(kept.split(')').length).toBeLessThanOrEqual(kept.split('(').length)
        }
      })
    )
  })

  it('gives back a clean address whole, whatever punctuation follows it', () => {
    const clean = fc
      .array(fc.constantFrom('a', 'b1', '(x)', '/', '-', '.a', '?q=1'), { minLength: 1, maxLength: 6 })
      .map((parts) => `https://x.org/${parts.join('')}`)
    fc.assert(
      fc.property(clean, tail, (url, after) => {
        expect(trimWebAddress(url + after)).toBe(url)
      })
    )
  })
})

describe('a bare address in exported HTML', () => {
  it('is linked without the punctuation after it', async () => {
    const { markdownToHtml } = await import('../../src/shared/markdown-html')
    const { html } = markdownToHtml('See https://x.org/a. And (https://y.org/b).')
    expect(html).toContain('<a href="https://x.org/a">https://x.org/a</a>.')
    expect(html).toContain('(<a href="https://y.org/b">https://y.org/b</a>).')
  })

  it('keeps a bracket that belongs to the address, and links nothing for a scheme alone', async () => {
    const { markdownToHtml } = await import('../../src/shared/markdown-html')
    expect(markdownToHtml('a (https://x.org/(b)) c').html).toContain('(<a href="https://x.org/(b)">https://x.org/(b)</a>) c')
    expect(markdownToHtml('see https://. ok').html).not.toContain('<a')
  })

  it('leaves a markdown link to the link it already is', async () => {
    const { markdownToHtml } = await import('../../src/shared/markdown-html')
    expect(markdownToHtml('[docs](https://x.org)').html).toBe('<p><a href="https://x.org">docs</a></p>')
  })
})
