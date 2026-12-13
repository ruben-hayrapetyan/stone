/**
 * The language a page names for a code block, for the fence to carry, so that Stone can run the block. Most
 * highlighters name it in a class on the `<pre>` or its `<code>`. GitHub, Jekyll's Rouge, MkDocs, Sphinx and Hexo
 * name it on a `<div>` or `<figure>` around them instead, so a clipped README's Python came in with no language
 * (PROGRESS.md decision 389).
 */

// `language-python` or `lang-js`, as most highlighters write it on the block.
const CODE_LANGUAGE_RE = /\b(?:language|lang)-([\w#+-]+)/i

// A wrapper's class: Rouge's and MkDocs's `language-ruby`, GitHub's `highlight-source-python`, Sphinx's
// `highlight-python3`. GitHub's `highlight-text-html-basic` names a grammar, not a language a fence knows.
const WRAPPER_NAME_RE = /^(?:(?:language|lang|highlight-source)-([\w#+-]+)|highlight-([\w#+]+))$/i

// What Sphinx and Hexo write where they name no language.
const NO_LANGUAGE = new Set(['default', 'none', 'plaintext'])

const WRAPPER_RE = /<(?:div|figure)\b([^>]*)>/gi
const CLASS_RE = /\sclass\s*=\s*["']([^"']*)["']/i

function wrapperLanguage(classes: string): string | undefined {
  const names = classes.trim().split(/\s+/)
  const named = names.map((name) => WRAPPER_NAME_RE.exec(name)).find(Boolean)
  // Hexo writes `highlight js`, the language a class of its own beside the highlighter's.
  const language = named ? (named[1] ?? named[2]) : names.length === 2 && names[0] === 'highlight' ? names[1] : ''
  return NO_LANGUAGE.has(language.toLowerCase()) ? undefined : language || undefined
}

/**
 * The language a block names on itself or its `<code>`, else the one the nearest of the wrappers that open just
 * before it names, else none.
 */
export function codeLanguage(wrappers: string, attributes: string, codeAttributes: string): string {
  const own = CODE_LANGUAGE_RE.exec(attributes) ?? CODE_LANGUAGE_RE.exec(codeAttributes)
  if (own) return own[1]
  const classes = [...wrappers.matchAll(WRAPPER_RE)].map((wrapper) => CLASS_RE.exec(wrapper[1])?.[1] ?? '')
  return classes.reverse().map(wrapperLanguage).find(Boolean) ?? ''
}
