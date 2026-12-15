/**
 * Where jshell's snippets are in a note's blocks, so that a Java error names the block and its line (decision 649).
 *
 * jshell splits each block it is handed into snippets, one a statement or declaration, numbers them across the whole
 * session, and names a frame by the snippet and the line in it: `at Box.get (#9:5)`. A block is told which number
 * its first snippet gets by an anchor written in front of it, an expression whose echo, `$12 ==> "…:SNIPPET"`,
 * carries its own number; the snippets after it are found by splitting the block as jshell does.
 */

/** A snippet's block, by the number its chip shows, and the block's line it starts on. */
export type SnippetPlaces = Map<number, { label: string; line: number }>

/** Words that carry a statement on past its end: `} else`, `} catch`, `} finally`. */
const GOES_ON = /^(else|catch|finally)\b/
/** What can follow a closing brace inside one statement: `}.toString()`, `};`, `}[0]`. */
const AFTER_BRACE = /^[.;[,?:+\-*/%&|^<>=!]/

/** The block's lines, from 1, on which jshell starts each of its snippets. */
export function snippetStarts(code: string): number[] {
  const starts: number[] = []
  let line = 1
  let depth = 0
  let open = false
  let ended: ';' | '}' | null = null
  let isDo = false
  let i = 0

  const pass = (to: number): void => {
    for (let k = i; k < to; k++) if (code[k] === '\n') line++
    i = to
  }
  const closing = (from: number, quote: string): number => {
    for (let k = from; k < code.length; k++) {
      if (code[k] === '\\') k++
      else if (code.startsWith(quote, k)) return k + quote.length
    }
    return code.length
  }

  while (i < code.length) {
    const rest = code.slice(i)
    if (/^\s/.test(rest)) pass(i + 1)
    else if (rest.startsWith('//')) pass(i + (rest.indexOf('\n') + 1 || rest.length))
    else if (rest.startsWith('/*')) pass(rest.includes('*/', 2) ? i + rest.indexOf('*/', 2) + 2 : code.length)
    else {
      if (ended !== null && !continues(rest, ended, isDo)) open = false
      ended = null
      if (!open) {
        open = true
        isDo = /^do\b/.test(rest)
        starts.push(line)
      }
      const quote = rest.startsWith('"""') ? '"""' : rest[0] === '"' || rest[0] === "'" ? rest[0] : null
      if (quote) pass(closing(i + quote.length, quote))
      else {
        const ch = rest[0]
        if ('([{'.includes(ch)) depth++
        else if (')]}'.includes(ch)) depth--
        if (depth === 0 && (ch === ';' || ch === '}')) ended = ch
        pass(i + 1)
      }
    }
  }
  return starts
}

/** Whether what comes after a statement's `;` or `}` is still that statement. */
function continues(rest: string, ended: ';' | '}', isDo: boolean): boolean {
  if (GOES_ON.test(rest) || (isDo && /^while\b/.test(rest))) return true
  return ended === '}' && AFTER_BRACE.test(rest)
}

/** Records where a block's snippets are, given the number jshell gives its first. */
export function placeBlock(places: SnippetPlaces, firstId: number, label: string, code: string): void {
  snippetStarts(code).forEach((line, k) => places.set(firstId + k, { label, line }))
}

/**
 * Output with each frame named by block and line where its snippet is known, and each variable by its own name rather
 * than the class jshell wraps it in: `"REPL.$JShell$11.s"` is `"s"`.
 */
export function placeFrames(text: string, places: SnippetPlaces): string {
  return text
    .replace(/\(#(\d+):(\d+)\)/g, (frame, id: string, line: string) => {
      const place = places.get(Number(id))
      return place ? `(<block ${place.label}>:${place.line + Number(line) - 1})` : frame
    })
    .replace(/REPL\.\$JShell\$\d+\w*\./g, '')
}

/** The anchor written in front of each block. */
export function anchorExpression(nonce: string): string {
  return `"${nonce}:SNIPPET"`
}

/** The anchor's own snippet number, when the line is its echo. */
export function anchorOf(line: string, nonce: string): number | null {
  const echo = /^\$(\d+) ==> (.*)$/.exec(line)
  return echo && echo[2] === anchorExpression(nonce) ? Number(echo[1]) : null
}

/** Whether a line not yet ended may still turn out to be the anchor's echo. */
export function couldBeAnchor(partial: string, nonce: string): boolean {
  const echo = /^\$(\d*)(.*)$/s.exec(partial)
  if (!echo) return false
  return echo[1] ? ` ==> ${anchorExpression(nonce)}`.startsWith(echo[2]) : echo[2] === ''
}
