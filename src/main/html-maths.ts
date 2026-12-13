/**
 * Equations as Stone's maths (PROGRESS.md decision 398). KaTeX, which Notion's HTML export and many blogs draw
 * maths with, writes an equation as MathML naming its TeX, beside a drawing of it that `html-unseen.ts` drops, and
 * both came in as letters run together: `E=mc2E=mc^2E=mc2`. Stone draws `$…$` and `$$…$$` with KaTeX itself.
 */

const MATH_RE = /<math\b([^>]*)>([\s\S]*?)<\/math>/gi
const TEX_RE = /<annotation\b[^>]*\bencoding\s*=\s*["']application\/x-tex["'][^>]*>([\s\S]*?)<\/annotation>/i
// KaTeX, as MathML does, marks an equation shown on lines of its own.
const DISPLAY_RE = /\bdisplay\s*=\s*["']block["']/i

/**
 * Each equation that names its TeX as that TeX, between `$` in its sentence or `$$` on lines of its own. One that
 * names none is left to come in as the letters it shows.
 */
export function texMaths(html: string): string {
  return html.replace(MATH_RE, (whole, attributes: string, inner: string) => {
    const tex = TEX_RE.exec(inner)?.[1].trim()
    if (!tex) return whole
    return DISPLAY_RE.test(attributes) ? `\n\n$$\n${tex}\n$$\n\n` : `$${tex}$`
  })
}
