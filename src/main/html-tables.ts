/**
 * A table's cells, placed as a browser lays them out. A markdown table can't join cells, and each cell was put in the
 * next place along, so after a cell two columns wide every value in its row moved a column to the left, and after a
 * cell two rows tall the next row's values moved into its column (decision 411). The places a cell covers are left
 * empty instead.
 */

const ROW_RE = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi
const CELL_RE = /<t[hd]\b([^>]*)>([\s\S]*?)<\/t[hd]>/gi

// The widest a browser lets a cell be, so a mistaken span can't make a table of a million empty columns.
const MOST_COLUMNS = 1000

/** How many columns or rows a cell's attributes say it spans: one when they say none, nothing or no number. */
function span(attributes: string, name: 'colspan' | 'rowspan'): number {
  const written = Number(new RegExp(String.raw`\s${name}\s*=\s*["']?(\d+)`, 'i').exec(attributes)?.[1] ?? 1)
  return Math.min(Math.max(written, 1), MOST_COLUMNS)
}

/**
 * The rows of a table's inside, each the HTML of its cells in the places they stand, a place covered by a cell
 * before it or above it empty. The table is as wide as its cells reach: a heading spanning 99 columns, as a page
 * writes "all of them", makes it no wider than its other rows.
 */
export function tableRows(inner: string): string[][] {
  // How many rows below each column is still covered by a cell above.
  const covered: number[] = []
  const rows = [...inner.matchAll(ROW_RE)].map((row) => {
    const places: string[] = []
    let reach = 0
    const pastCovered = (): void => {
      while ((covered[places.length] ?? 0) > 0) {
        covered[places.length]--
        places.push('')
      }
    }
    for (const [, attributes, words] of row[1].matchAll(CELL_RE)) {
      pastCovered()
      const start = places.length
      const down = span(attributes, 'rowspan') - 1
      for (let across = span(attributes, 'colspan'); across > 0; across--) {
        covered[places.length] = down
        places.push(places.length === start ? words : '')
      }
      reach = start + 1
    }
    // A column covered past the row's last cell is covered in this row too.
    for (let column = places.length; column < covered.length; column++) {
      covered[column] = Math.max(covered[column] - 1, 0)
    }
    return { places, reach }
  })
  const width = rows.reduce((widest, row) => Math.max(widest, row.reach), 0)
  return rows.map((row) => row.places.slice(0, width))
}
