/**
 * Whether a paste's HTML is converted to markdown (third audit, editor 15). A paste of formatted text came in as its
 * plain words, its bold, links, lists and tables lost. Only HTML holding something markdown can say is converted: a
 * copy from a code editor or a terminal is text in coloured spans and blocks, and converting it would only add
 * backslashes before its stars and underscores.
 */
const MARKDOWN_TAGS = 'b|strong|i|em|s|del|strike|mark|u|sup|sub|ul|ol|li|table|h[1-6]|blockquote|pre|code|img|hr'
const MARKDOWN_TAG_RE = new RegExp(`<(?:${MARKDOWN_TAGS})(?=[\\s>/])`, 'i')
const LINK_RE = /<a\s[^>]*\bhref\s*=/i

export function htmlWorthConverting(html: string): boolean {
  return MARKDOWN_TAG_RE.test(html) || LINK_RE.test(html)
}
