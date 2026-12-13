/**
 * The addresses a link may hand to another program, and the address of a link Stone makes (PROGRESS.md decision
 * 377). A link made from `www.example.com` was written without its scheme, which a click reads as a file in the
 * vault; and a click on a mail link, which Stone makes from a pasted `mailto:` address, was refused without a word.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { madeLinkAddress, outsideRefusal } from '../../src/shared/autolink'

describe('the address of a link Stone makes (decision 377)', () => {
  it('gives a www. address its scheme', () => {
    expect(madeLinkAddress('www.example.com/a?b=1')).toBe('https://www.example.com/a?b=1')
    expect(madeLinkAddress('WWW.Example.com')).toBe('https://WWW.Example.com')
  })

  it('leaves an address with a scheme as it is', () => {
    expect(madeLinkAddress('http://www.example.com')).toBe('http://www.example.com')
    expect(madeLinkAddress('mailto:me@example.com')).toBe('mailto:me@example.com')
  })
})

describe('what a link may hand to another program (decision 377)', () => {
  it('is a web page or a mail to write', () => {
    expect(outsideRefusal('https://example.com')).toBeNull()
    expect(outsideRefusal('HTTP://example.com')).toBeNull()
    expect(outsideRefusal('mailto:me@example.com?subject=Hi')).toBeNull()
  })

  it('is nothing else, and says so', () => {
    expect(outsideRefusal('ftp://example.com/x')).toBe('Stone opens web and mail links, and not "ftp://example.com/x".')
    expect(outsideRefusal('javascript:void(0)')).toBe('Stone opens web and mail links, and not "javascript:void(0)".')
    expect(outsideRefusal('file:///etc/hosts')).not.toBeNull()
    expect(outsideRefusal('www.example.com')).not.toBeNull()
    expect(outsideRefusal('https:example.com')).not.toBeNull()
  })
})

describe('the address of a link Stone makes, for any web address (decision 377)', () => {
  it('may be handed to the browser', () => {
    fc.assert(
      fc.property(fc.webUrl().map((url) => url.replace(/^https?:\/\//, '')), fc.boolean(), (rest, www) => {
        const written = www ? `www.${rest}` : `https://${rest}`
        expect(outsideRefusal(madeLinkAddress(written))).toBeNull()
      })
    )
  })
})
