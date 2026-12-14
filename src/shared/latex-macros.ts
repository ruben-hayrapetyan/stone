/**
 * A note-wide macro preamble, Overleaf style.
 *
 * `\newcommand{\R}{\mathbb{R}}` written anywhere in a note — inside a math
 * block or out — defines `\R` for every equation in that note, not just the
 * one it was written in. Scanned fresh from the raw text rather than relying
 * on KaTeX's own macro persistence, because that only accumulates in the
 * order widgets happen to render, which is not the order they appear in a
 * document once the editor stops rendering everything off-screen.
 */
const NEWCOMMAND_RE =
  /\\(?:re)?newcommand\*?\s*\{?\\([a-zA-Z]+)\}?(?:\[\d+\])?(?:\[[^\]]*\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g
const DEF_RE = /\\def\s*\\([a-zA-Z]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g

export function collectLatexMacros(text: string): Record<string, string> {
  const macros: Record<string, string> = {}
  for (const re of [NEWCOMMAND_RE, DEF_RE]) {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(text))) {
      macros[`\\${m[1]}`] = m[2]
    }
  }
  return macros
}
