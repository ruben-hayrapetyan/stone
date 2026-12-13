/**
 * The repeat rules Obsidian Tasks writes after `🔁` beyond a plain interval: the days of the week a task falls on,
 * the day of the month, and "when done" (decision 493). They are scheduled as Obsidian Tasks schedules them, by the
 * calendar rules its rrule library follows: the next day the rule names after the day the task was due, or ticked,
 * in weeks that start on Monday, skipping a month that lacks the day.
 */

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const DAY = String.raw`(?:sun|mon|tues|wednes|thurs|fri|satur)day`
const DAYS = String.raw`${DAY}(?:\s*(?:,\s*(?:and\s+)?|and\s+)${DAY})*`
const MONTH_DAY = String.raw`(?:\d{1,2}(?:st|nd|rd|th)|last)`
const UNIT = String.raw`(?:day|week|month|year)s?`

const ON = String.raw`\s+on\s+(?:the\s+${MONTH_DAY}|${DAYS})`

/** A rule as Obsidian Tasks writes it, whole: `every 2 weeks on Monday, Friday when done`. */
export const REPEAT_RULE = String.raw`every\s+(?:weekday|${DAYS}|(?:\d+\s+)?${UNIT}(?:${ON})?)(?:\s+when\s+done)?`

const WHEN_DONE = /\s+when\s+done$/
const ON_DAYS = new RegExp(String.raw`^every\s+(?:(?:(\d+)\s+)?weeks?\s+on\s+)?(${DAYS})$`)
const ON_MONTH_DAY = new RegExp(String.raw`^every\s+(?:(\d+)\s+)?months?\s+on\s+the\s+(${MONTH_DAY})$`)
/** A month's days repeat their pattern within twelve steps of any count, so a day not met by then never comes. */
const MONTH_STEPS = 13

/** Whether the rule counts from the day the task is ticked rather than the day it was due. */
export const isWhenDone = (rule: string): boolean => WHEN_DONE.test(rule)

/** The rule without its "when done". */
export const withoutWhenDone = (rule: string): string => rule.replace(WHEN_DONE, '')

/**
 * The next day after `from` that a rule naming days of the week or of the month falls on. Undefined when the rule
 * names none, so the plain rules take it; null when the days it names never come.
 */
export function nextNamedDay(from: Date, rule: string): Date | null | undefined {
  const onDays = ON_DAYS.exec(rule)
  if (onDays) return nextWeekday(from, Number(onDays[1] ?? 1), weekdaysIn(onDays[2]))
  const onMonthDay = ON_MONTH_DAY.exec(rule)
  if (onMonthDay) return nextMonthDay(from, Number(onMonthDay[1] ?? 1), onMonthDay[2])
  return undefined
}

/** The days a list names, counted from Monday as 0, in order. */
function weekdaysIn(list: string): number[] {
  const named = list.match(new RegExp(DAY, 'g'))!
  return named.map((name) => (DAY_NAMES.indexOf(name) + 6) % 7).sort((a, b) => a - b)
}

/** A listed day later in this week, or else the first listed day of the week `every` weeks on. */
function nextWeekday(from: Date, every: number, days: number[]): Date | null {
  if (every === 0) return null
  const today = (from.getDay() + 6) % 7
  const later = days.find((day) => day > today)
  return shifted(from, later === undefined ? 7 * every - today + days[0] : later - today)
}

/** The named day of this month if it is still to come, or of the month `every` months on that has it. */
function nextMonthDay(from: Date, every: number, named: string): Date | null {
  if (every === 0) return null
  const wanted = named === 'last' ? null : parseInt(named, 10)
  for (let step = 0; step < MONTH_STEPS; step++) {
    const month = new Date(from.getFullYear(), from.getMonth() + step * every, 1)
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
    const date = wanted ?? last
    if (date < 1 || date > last) continue
    const found = new Date(month.getFullYear(), month.getMonth(), date)
    if (found > from) return found
  }
  return null
}

function shifted(from: Date, days: number): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + days)
}
