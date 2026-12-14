/**
 * Text as a search compares it: in one Unicode form and one case. A name or a word written with `ñ` as one character
 * and typed with `n` and a combining tilde, as macOS and some keyboards write it, looked like the same word and did
 * not match it (third audit, files-search 4).
 */
export function folded(text: string): string {
  return text.normalize('NFC').toLowerCase()
}

/**
 * Escaped text as a pattern that matches each of its letters in either form, one character or a letter and its marks,
 * so a match is found, and replaced, where it stands in a note written in either.
 */
export function eitherForm(escaped: string): string {
  return [...escaped.normalize('NFC')]
    .map((char) => {
      const apart = char.normalize('NFD')
      return apart === char ? char : `(?:${char}|${apart})`
    })
    .join('')
}
