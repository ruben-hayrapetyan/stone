import { flowList, yamlScalar } from '@shared/frontmatter'

/**
 * A Notion page's property, a `Name: value` line under its title, as a frontmatter line; none when it is empty.
 * A value YAML would misread is quoted as the properties panel quotes it: a value starting with `@` broke the
 * frontmatter, and one in double quotes lost its quotes and read its backslashes as escapes. The tags are a list,
 * each tag whole and its spaces dashes, as an Evernote tag's are: written as a string, `Big idea, Work` was the
 * three tags Big, idea and Work (decision 345).
 */
export function notionProperty(name: string, value: string): string | null {
  const key = propertyKey(name)
  const text = value.trim()
  if (!text) return null
  if (key === 'tags') return `tags: ${flowList(text.split(',').map((tag) => tag.trim().replace(/\s+/g, '-')))}`
  return `${key}: ${yamlScalar(notionDate(text) ?? text)}`
}

// A name starting as the body might, with a space, a list mark, `#`, `>`, `|` or a link's `[`, starts no property;
// nor does a web address, as a name's colon is followed by a space or by nothing.
const PROPERTY_LINE_RE = /^([^\s:#>|\[*+-][^:\n]{0,59}):(?:[ \t]+(.*))?$/

/**
 * A `Name: value` line of the block Notion writes under a database page's title. Names were read from letters,
 * digits, spaces, `_` and `-` alone, so `Done?: Yes`, `Estimate (h): 3` or `Créé le: …` ended the block, and the
 * properties after it came in as body text (third audit, import 9).
 */
export function notionPropertyLine(line: string): { name: string; value: string } | null {
  const found = PROPERTY_LINE_RE.exec(line)
  return found ? { name: found[1], value: found[2] ?? '' } : null
}

// What no plain YAML key starts with, as the panel lists keys (`TOP_KEY_RE` in frontmatter.ts); `<<` and `~` are
// keys YAML reads as a merge and as null.
const NOT_KEY_START_RE = /^[\s#'"\-?,&*!|>%@`<~]+/

/**
 * A property's name as a key the panel lists and YAML reads plain: `% Complete` made the frontmatter unreadable, and
 * `# Guests` was read as a comment and lost (third audit, import 4). A colon or a bracket is read as a space.
 */
function propertyKey(name: string): string {
  const words = name.toLowerCase().replace(/[:[\]{}]/g, ' ').replace(NOT_KEY_START_RE, '').trim()
  return words.replace(/\s+/g, '-') || 'property'
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october',
  'november', 'december']
// On a 12-hour clock, or a 24-hour one, as Notion writes a date whose property is set so; that came in as words
// (third audit, import 10).
const TIME = String.raw`(\d{1,2}):(\d{2})(?: ?([ap]m))?`
const NAMED_DAY = new RegExp(String.raw`^([a-z]{3,9})\.? (\d{1,2}), (\d{4})(?: ${TIME})?$`, 'i')
const YEAR_FIRST = new RegExp(String.raw`^(\d{4})/(\d{2})/(\d{2})(?: ${TIME})?$`, 'i')
const TIME_ONLY = new RegExp(String.raw`^${TIME}$`, 'i')

/**
 * A date as Notion writes one, `December 1, 2026` with or without a time, or a range of two, as `2026-12-01`,
 * `2026-12-01T10:00` or `2026-12-01 → 2026-12-03`; null for anything else. It came in as words, which views sorted
 * and filtered as words (decision 502). A month and day both written as numbers could be read two ways, so are left.
 */
function notionDate(value: string): string | null {
  const [start, end, ...more] = value.split(/\s*→\s*/)
  const from = notionDay(start)
  if (!from || more.length > 0) return null
  if (end === undefined) return from
  const endTime = TIME_ONLY.exec(end)
  // A range within one day ends with a time alone.
  const to = endTime && from.includes('T') ? withClock(from.slice(0, 10), clockOf(endTime.slice(1))) : notionDay(end)
  return to && `${from} → ${to}`
}

/** One date Notion wrote, with or without a time, as ISO; null when it is no date. */
function notionDay(text: string): string | null {
  const named = NAMED_DAY.exec(text)
  if (named) return isoDay(Number(named[3]), monthNamed(named[1]), Number(named[2]), named.slice(4))
  const yearFirst = YEAR_FIRST.exec(text)
  if (yearFirst) return isoDay(Number(yearFirst[1]), Number(yearFirst[2]), Number(yearFirst[3]), yearFirst.slice(4))
  return null
}

/** The month a name or its first letters stand for, 1 to 12, or 0 for none. */
function monthNamed(word: string): number {
  return MONTHS.findIndex((name) => name.startsWith(word.toLowerCase())) + 1
}

function isoDay(year: number, month: number, day: number, time: (string | undefined)[]): string | null {
  const date = new Date(year, month - 1, day)
  const real = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  if (month === 0 || !real) return null
  const iso = `${year}-${pad(month)}-${pad(day)}`
  return time[0] === undefined ? iso : withClock(iso, clockOf(time))
}

/** `10:00 AM` or `14:00` on a 24-hour clock, `10:00` and `14:00`; null for no such time. */
function clockOf([hours, minutes, half]: (string | undefined)[]): string | null {
  const hour = Number(hours)
  if (Number(minutes) > 59) return null
  if (half === undefined) return hour < 24 ? `${pad(hour)}:${minutes}` : null
  if (hour < 1 || hour > 12) return null
  return `${pad((hour % 12) + (half.toLowerCase() === 'pm' ? 12 : 0))}:${minutes}`
}

const withClock = (day: string, clock: string | null): string | null => clock && `${day}T${clock}`
const pad = (n: number): string => String(n).padStart(2, '0')
