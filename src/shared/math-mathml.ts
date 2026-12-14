/**
 * A page's maths set as MathML, for the HTML export (third audit, editor 16). The page held each equation's TeX and no
 * KaTeX, so a browser showed the source, where the editor and print set it. MathML is drawn by the browser itself,
 * with no script, stylesheet or font to send beside the page.
 */
import katex from 'katex'
import { collectLatexMacros } from './latex-macros'
import { unescapeHtml } from './markdown-html'

/** The element `markdownToHtml` writes for maths, its source in `data-tex` and again, escaped, as its text. */
const MATH_ELEMENT_RE = /<(span|div) class="md-math( md-math--block)?" data-tex="([^"]*)">[^<]*<\/\1>/g

/** The page with each equation set, by the macros the note defines; one KaTeX cannot read shows its source, marked. */
export function mathAsMathml(html: string, markdown: string): string {
  const macros = collectLatexMacros(markdown)
  return html.replace(MATH_ELEMENT_RE, (_element, tag: string, block: string | undefined, tex: string) => {
    const set = katex.renderToString(unescapeHtml(tex), {
      displayMode: block !== undefined,
      output: 'mathml',
      throwOnError: false,
      strict: 'ignore',
      macros: { ...macros }
    })
    return `<${tag} class="md-math${block ?? ''}" data-tex="${tex}">${set}</${tag}>`
  })
}
