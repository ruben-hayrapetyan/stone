/**
 * Where a bare web address in prose ends.
 *
 * A bare address took everything up to the next space, so the full stop of
 * "see https://x.org." was linked and the link led nowhere, while one with
 * brackets in it, as Wikipedia's have, was cut off at the first bracket. The
 * rules are GitHub's for autolinks: punctuation at the end belongs to the
 * sentence, and a closing bracket belongs to the address only when it closes
 * one opened inside it. Semicolons and quotes count as punctuation here too,
 * since prose ends on them far more often than addresses do.
 */

const TRAILING = /[?!.,:;*_~'"]$/
const ENTITY = /&[a-z0-9]+;$/i

const count = (text: string, char: string): number => text.split(char).length - 1

/** The address a bare candidate really is, with what belongs to the sentence around it dropped. */
export function trimWebAddress(candidate: string): string {
  let url = candidate
  for (;;) {
    const entity = ENTITY.exec(url)
    if (entity) url = url.slice(0, entity.index)
    else if (TRAILING.test(url)) url = url.slice(0, -1)
    else if (url.endsWith(')') && count(url, ')') > count(url, '(')) url = url.slice(0, -1)
    else return url
  }
}

/** The address a candidate holds, or null when only a scheme is left once the sentence's punctuation is dropped. */
export function bareAddress(candidate: string): string | null {
  const url = trimWebAddress(candidate)
  return /^https?:\/\/./i.test(url) ? url : null
}

// CommonMark's autolinks: a scheme of two to 32 characters and what follows it up to the bracket, or an email.
const ANGLE_URI_RE = /^[a-z][a-z0-9+.-]{1,31}:[^\s<>]*$/i
const ANGLE_EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i

/** Whether `<text>` is an autolink, which the editor draws without its brackets (decision 332). */
export function isAngleAddress(text: string): boolean {
  return ANGLE_URI_RE.test(text) || ANGLE_EMAIL_RE.test(text)
}
