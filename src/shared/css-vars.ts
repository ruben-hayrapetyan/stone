/**
 * A page exported with figures drawn in it is read with none of Stone's style sheets, so the theme values its
 * figures' styles read are written out beside them (decision 662).
 */

const READ = /var\(\s*(--[\w-]+)/g

/** The custom properties a style sheet or a page reads, each once, in the order first read. */
export function customPropertiesRead(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(READ), (match) => match[1]))]
}

/** A `:root` block setting each property to its value; one with no value is left out. */
export function rootBlock(values: [string, string][]): string {
  const set = values.filter(([, value]) => value.trim() !== '')
  return set.length === 0 ? '' : `:root { ${set.map(([name, value]) => `${name}: ${value.trim()};`).join(' ')} }`
}
