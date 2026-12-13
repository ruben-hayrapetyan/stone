/**
 * Entities in HTML, read as a browser reads them (PROGRESS.md decision 376). Only six names were known, so a saved
 * page's or an Evernote note's `caf&eacute; &mdash;` came in as written; an emoji's number was cut to sixteen bits;
 * and the numbers Word wrote for its quotes and dashes came in as control characters. The names are HTML 4's, the
 * set XHTML and Evernote's ENML define, which browsers still read.
 */

/** Names given in order to the code points from the first on; `-` stands for one with no name. */
const RUNS: [number, string][] = [
  [
    160,
    'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute ' +
      'micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring ' +
      'AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml ' +
      'times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil ' +
      'egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ' +
      'ugrave uacute ucirc uuml yacute thorn yuml'
  ],
  [913, 'Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho - Sigma Tau Upsilon'],
  [934, 'Phi Chi Psi Omega'],
  [945, 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigmaf sigma tau'],
  [965, 'upsilon phi chi psi omega'],
  [8194, 'ensp emsp'],
  [8204, 'zwnj zwj lrm rlm'],
  [8211, 'ndash mdash'],
  [8216, 'lsquo rsquo sbquo - ldquo rdquo bdquo - dagger Dagger bull'],
  [8592, 'larr uarr rarr darr harr'],
  [8656, 'lArr uArr rArr dArr hArr'],
  [8704, 'forall - part exist - empty - nabla isin notin - ni'],
  [8743, 'and or cap cup int'],
  [8834, 'sub sup nsub - sube supe'],
  [8968, 'lceil rceil lfloor rfloor']
]

const SINGLES: Record<string, number> = {
  quot: 34, amp: 38, apos: 39, lt: 60, gt: 62, OElig: 338, oelig: 339, Scaron: 352, scaron: 353, Yuml: 376,
  fnof: 402, circ: 710, tilde: 732, thetasym: 977, upsih: 978, piv: 982, thinsp: 8201, hellip: 8230, permil: 8240,
  prime: 8242, Prime: 8243, lsaquo: 8249, rsaquo: 8250, oline: 8254, frasl: 8260, euro: 8364, image: 8465,
  weierp: 8472, real: 8476, trade: 8482, alefsym: 8501, crarr: 8629, prod: 8719, sum: 8721, minus: 8722,
  lowast: 8727, radic: 8730, prop: 8733, infin: 8734, ang: 8736, there4: 8756, sim: 8764, cong: 8773, asymp: 8776,
  ne: 8800, equiv: 8801, le: 8804, ge: 8805, oplus: 8853, otimes: 8855, perp: 8869, sdot: 8901, lang: 10216,
  rang: 10217, loz: 9674, spades: 9824, clubs: 9827, hearts: 9829, diams: 9830
}

function namedCharacters(): Map<string, string> {
  const named = new Map(Object.entries(SINGLES).map(([name, code]) => [name, String.fromCodePoint(code)]))
  for (const [first, names] of RUNS) {
    names.split(' ').forEach((name, at) => {
      if (name !== '-') named.set(name, String.fromCodePoint(first + at))
    })
  }
  // A space that does not break is read as a plain one, which search finds and a line wraps at.
  named.set('nbsp', ' ')
  return named
}

const NAMED = namedCharacters()

// What Windows-1252 puts at 0x80 to 0x9F, which HTML reads a number there as; `-` for a number it reads as written.
const WORD_CHARACTERS = '€-‚ƒ„…†‡ˆ‰Š‹Œ-Ž--‘’“”•–—˜™š›œ-žŸ'

function numbered(code: number): string {
  if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '\u{FFFD}'
  const word = code >= 0x80 && code <= 0x9f ? WORD_CHARACTERS[code - 0x80] : '-'
  return word === '-' ? String.fromCodePoint(code) : word
}

const ENTITY_RE = /&(?:#(\d+)|#x([0-9a-f]+)|([a-z][a-z0-9]*));/gi

/** The text with its entities read, each once, so an escaped one, `&amp;lt;`, stays one. */
export function decodeEntities(input: string): string {
  return input.replace(ENTITY_RE, (entity, decimal?: string, hex?: string, name?: string) => {
    if (decimal !== undefined) return numbered(Number(decimal))
    if (hex !== undefined) return numbered(parseInt(hex, 16))
    return NAMED.get(name as string) ?? entity
  })
}
