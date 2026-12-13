/**
 * GitHub's alerts as Stone's callouts (PROGRESS.md decision 390). A README's `> [!NOTE]` reaches the clipper as a
 * `<div class="markdown-alert markdown-alert-note">` whose first paragraph is the kind's name, and it came in as that
 * name and a paragraph, its box and kind lost. Each becomes a quote opening on `[!note]`, as GitHub's source writes
 * it, for the converter's quote rule to write.
 */

// An alert's opening, with the paragraph naming its kind, whose icon is gone by now.
const ALERT_RE = new RegExp(
  String.raw`<div\b[^>]*\bmarkdown-alert-(?!title\b)([a-z]+)\b[^>]*>\s*` +
    String.raw`(?:<p\b[^>]*\bmarkdown-alert-title\b[^>]*>[\s\S]*?<\/p>)?`,
  'gi'
)
const DIV_RE = /<(\/?)div\b[^>]*>/gi

/** The `</div>` that closes the one opened before `from`, past the others it holds; or null when none does. */
function closingDiv(html: string, from: number): RegExpExecArray | null {
  const divs = new RegExp(DIV_RE.source, 'gi')
  divs.lastIndex = from
  let depth = 1
  for (let tag = divs.exec(html); tag; tag = divs.exec(html)) {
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
    const close = closingDiv(html, alerts.lastIndex)
    if (!close) continue
    // The break keeps the kind on a line of its own, where the HTML's own line breaks are spaces.
    out += `${html.slice(copied, alert.index)}<blockquote>[!${alert[1].toLowerCase()}]<br>`
    out += `${html.slice(alerts.lastIndex, close.index)}</blockquote>`
    copied = close.index + close[0].length
    alerts.lastIndex = copied
  }
  return out + html.slice(copied)
}
