/**
 * The language a page names for a code block, for the fence to carry, so that Stone can run the block. Most
 * highlighters name it in a class on the `<pre>` or its `<code>`. GitHub, Jekyll's Rouge, MkDocs, Sphinx and Hexo
 * name it on a `<div>` or `<figure>` around them instead, so a clipped README's Python came in with no language
 * (PROGRESS.md decision 389). Astro's highlighter and rehype-pretty-code name it in a `data-language` attribute, and
 * Stone's own HTML export in `data-lang` (decision 401).
 */

// `language-python` or `lang-js`, as most highlighters write it on the block.
const CODE_LANGUAGE_RE = /\b(?:language|lang)-([\w#+-]+)/i

// A wrapper's class: Rouge's and MkDocs's `language-ruby`, GitHub's `highlight-source-python`, Sphinx's
// `highlight-python3`. GitHub's `highlight-text-html-basic` names a grammar, not a language a fence knows.
const WRAPPER_NAME_RE = /^(?:(?:language|lang|highlight-source)-([\w#+-]+)|highlight-([\w#+]+))$/i

// `data-language="ts"` or `data-lang="ts"`, on the block or its `<code>`.
const DATA_LANGUAGE_RE = /\sdata-lang(?:uage)?\s*=\s*["']([\w#+-]+)["']/i

// What Sphinx, Hexo, Astro, Prism and Rouge write where they name no language, and Notion's "Plain Text", which a
// class reads as "Plain" (decision 416).
const NO_LANGUAGE = new Set(['default', 'none', 'plaintext', 'plain'])

const WRAPPER_RE = /<(?:div|figure)\b([^>]*)>/gi
const CLASS_RE = /\sclass\s*=\s*["']([^"']*)["']/i

function wrapperLanguage(classes: string): string | undefined {
  const names = classes.trim().split(/\s+/)
  const named = names.map((name) => WRAPPER_NAME_RE.exec(name)).find(Boolean)
  // Hexo writes `highlight js`, the language a class of its own beside the highlighter's.
  const language = named ? (named[1] ?? named[2]) : names.length === 2 && names[0] === 'highlight' ? names[1] : ''
  return NO_LANGUAGE.has(language.toLowerCase()) ? undefined : language || undefined
}

/** The language a block names in an attribute on itself or its `<code>`, unless it names plain text. */
function dataLanguage(attributes: string, codeAttributes: string): string | undefined {
  const named = (DATA_LANGUAGE_RE.exec(attributes) ?? DATA_LANGUAGE_RE.exec(codeAttributes))?.[1]
  return named && !NO_LANGUAGE.has(named.toLowerCase()) ? named : undefined
}

/**
 * The language a block names in a class on itself or its `<code>`, else in an attribute there, else the one the
 * nearest of the wrappers that open just before it names, else none.
 */
export function codeLanguage(wrappers: string, attributes: string, codeAttributes: string): string {
  const own = (CODE_LANGUAGE_RE.exec(attributes) ?? CODE_LANGUAGE_RE.exec(codeAttributes))?.[1]
  if (own) return NO_LANGUAGE.has(own.toLowerCase()) ? '' : own
  const named = dataLanguage(attributes, codeAttributes)
  if (named) return named
  const classes = [...wrappers.matchAll(WRAPPER_RE)].map((wrapper) => CLASS_RE.exec(wrapper[1])?.[1] ?? '')
  return classes.reverse().map(wrapperLanguage).find(Boolean) ?? ''
}
