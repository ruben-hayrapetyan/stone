/**
 * Whether a key belongs to an input method still composing text, as Japanese, Chinese and Korean are typed. The Enter
 * that picks a candidate and the Escape that drops one reach the page as keys like any other, so a field that acted
 * on them opened, renamed or sent the half-typed text, or closed with it (decision 288). Chromium marks such a key as
 * composing, and gives the code 229 to a key the input method took.
 */
export function composing(event: { isComposing: boolean; keyCode: number }): boolean {
  return event.isComposing || event.keyCode === 229
}
