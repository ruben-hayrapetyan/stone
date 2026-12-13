/**
 * GitHub's alerts and Notion's callouts as Stone's callouts. A README's `> [!NOTE]` reaches the clipper as a
 * `<div class="markdown-alert markdown-alert-note">` whose first paragraph is the kind's name, and it came in as that
 * name and a paragraph, its box and kind lost (PROGRESS.md decision 390); Notion's HTML export lost its callouts'
 * boxes the same way (decision 396). Each becomes a quote opening on `[!kind]`, for the converter's quote rule to
 * write.
 */

// An alert's opening, with the paragraph naming its kind, whose icon is gone by now.
const ALERT_RE = new RegExp(
  String.raw`<div\b[^>]*\bmarkdown-alert-(?!title\b)([a-z]+)\b[^>]*>\s*` +
    String.raw`(?:<p\b[^>]*\bmarkdown-alert-title\b[^>]*>[\s\S]*?<\/p>)?`,
  'gi'
)
const DIV_RE = /<(\/?)div\b[^>]*>/gi
const FIGURE_RE = /<(\/?)figure\b[^>]*>/gi

// Notion's callout: a figure holding its icon in a `<div>` of no other, if it has one, and its words in the next
// `<div>`, which runs to the figure's end. Read within the figure: a pattern running on past it joined a callout of
// another shape to the next one, and a page of callouts that never closed took minutes (decision 405).
const NOTION_CALLOUT_RE = /<figure\b[^>]*\bcallout\b[^>]*>/gi
const CALLOUT_OPENING_RE = /^\s*(?:<div\b[^>]*>((?:(?!<\/?div\b)[\s\S])*)<\/div>\s*)?<div\b[^>]*>/i
const CALLOUT_END_RE = /<\/div>\s*$/

/**
 * The tag that closes the element `tags` names, opened before `from`, past the others of its name it holds; or null
 * when none does.
 */
function closing(html: string, from: number, tags: RegExp): RegExpExecArray | null {
  const found = new RegExp(tags.source, 'gi')
  found.lastIndex = from
  let depth = 1
  for (let tag = found.exec(html); tag; tag = found.exec(html)) {
    depth += tag[1] ? -1 : 1
    if (depth === 0) return tag
  }
  return null
}

export function githubAlerts(html: string): string {
  const alerts = new RegExp(ALERT_RE.source, 'gi')
  let out = ''
  let copied = 0
  for (let alert = alerts.exec(html); alert; alert = alerts.exec(html)) {
    const close = closing(html, alerts.lastIndex, DIV_RE)
    if (!close) continue
    // The break keeps the kind on a line of its own, where the HTML's own line breaks are spaces.
    out += `${html.slice(copied, alert.index)}<blockquote>[!${alert[1].toLowerCase()}]<br>`
    out += `${html.slice(alerts.lastIndex, close.index)}</blockquote>`
    copied = close.index + close[0].length
    alerts.lastIndex = copied
  }
  return out + html.slice(copied)
}

/** Each Notion callout as a note callout, its icon before its first words, as Notion's markdown export has it. */
export function notionHtmlCallouts(html: string): string {
  const callouts = new RegExp(NOTION_CALLOUT_RE.source, 'gi')
  let out = ''
  let copied = 0
  for (let callout = callouts.exec(html); callout; callout = callouts.exec(html)) {
    const close = closing(html, callouts.lastIndex, FIGURE_RE)
    const inner = close ? html.slice(callouts.lastIndex, close.index) : ''
    const opening = CALLOUT_OPENING_RE.exec(inner)
    if (!close || !opening || !CALLOUT_END_RE.test(inner)) continue
    const mark = (opening[1] ?? '').replace(/<[^>]+>/g, '').trim()
    const body = inner.slice(opening[0].length).replace(CALLOUT_END_RE, '')
    const words = mark ? body.replace(/^\s*(?:<p\b[^>]*>)?/, (start) => `${start}${mark} `) : body
    out += `${html.slice(copied, callout.index)}<blockquote>[!note]<br>${words}</blockquote>`
    copied = close.index + close[0].length
    callouts.lastIndex = copied
  }
  return out + html.slice(copied)
}
