/**
 * Evernote 10's tasks. A note keeps them beside its content, each a `<task>` naming the group it belongs to, and the
 * content marks each group's place with a `<div>` styled `--en-task-group:true` and `--en-id`. The import read only
 * the content, so every task was lost (decision 363).
 */

export interface EnexTask {
  /** As the export writes it, entities and all, for the content's HTML to hold. */
  title: string
  done: boolean
  /** The `--en-id` of the place in the content where its group is shown. */
  group: string
  /** Evernote's order within the group, compared as text. */
  order: string
  /** `YYYY-MM-DD`, with `THH:MM` when Evernote gave it a time, in the task's own time zone. */
  due: string | null
  /** Flagged as important in Evernote, which Stone writes as high priority. */
  flagged: boolean
}

const TASK_RE = /<task>([\s\S]*?)<\/task>/g
const UTC_STAMP_RE = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/
const PLACE_RE = /<div\b[^>]*--en-task-group\s*:\s*true[^>]*>\s*<\/div>/gi
const PLACE_ID_RE = /--en-id\s*:\s*([^;"']*)/i

const field = (task: string, name: string): string | undefined =>
  new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(task)?.[1].trim()

/** The tasks of one note's `<note>` block, read from beside its content, never from inside it. */
export function enexTasks(note: string): EnexTask[] {
  const outside = note.replace(/<content>[\s\S]*?<\/content>/, '')
  return [...outside.matchAll(TASK_RE)].map(([, task]) => ({
    title: field(task, 'title') ?? '',
    // Evernote's export names a finished task `completed`, and some exports `closed`.
    done: /^(?:completed|closed)$/i.test(field(task, 'taskStatus') ?? ''),
    group: field(task, 'taskGroupNoteLevelID') ?? '',
    order: field(task, 'sortWeight') ?? '',
    due: dueOf(task),
    flagged: field(task, 'taskFlag') === 'true'
  }))
}

/** When a task is due, on the day and at the time of its own time zone, or of UTC when it names none that exists. */
function dueOf(task: string): string | null {
  const stamp = UTC_STAMP_RE.exec(field(task, 'dueDate') ?? '')
  if (!stamp) return null
  const [year, month, day, hour, minute, second] = stamp.slice(1).map(Number)
  const parts = partsIn(new Date(Date.UTC(year, month - 1, day, hour, minute, second)), field(task, 'timeZone'))
  const date = `${parts.year}-${parts.month}-${parts.day}`
  return field(task, 'dueDateUIOption') === 'date_time' ? `${date}T${parts.hour}:${parts.minute}` : date
}

function partsIn(instant: Date, timeZone = 'UTC'): Record<string, string> {
  const format = (zone: string): Intl.DateTimeFormat =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    })
  let formatter: Intl.DateTimeFormat
  try {
    formatter = format(timeZone)
  } catch {
    formatter = format('UTC')
  }
  return Object.fromEntries(formatter.formatToParts(instant).map((part) => [part.type, part.value]))
}

/**
 * The content with each group of tasks as a checklist where the note shows it, in Evernote's order. A group whose
 * place the content does not show comes at the end, and a place with no tasks goes.
 */
export function withTasks(content: string, tasks: EnexTask[]): string {
  const groups = new Map<string, EnexTask[]>()
  for (const task of tasks) groups.set(task.group, [...(groups.get(task.group) ?? []), task])
  for (const group of groups.values()) group.sort((a, b) => Number(a.order > b.order) - Number(a.order < b.order))
  const placed = content.replace(PLACE_RE, (place) => {
    const id = PLACE_ID_RE.exec(place)?.[1].trim() ?? ''
    const group = groups.get(id) ?? []
    groups.delete(id)
    return checklist(group)
  })
  return placed + checklist([...groups.values()].flat())
}

/** Tasks as the list Evernote 10 writes a checklist as, which the converter reads as tasks (decision 357). */
function checklist(tasks: EnexTask[]): string {
  if (tasks.length === 0) return ''
  const items = tasks.map((task) => {
    const due = task.due ? ` @${task.due}` : ''
    return `<li style="--en-checked:${task.done};">${task.title}${due}${task.flagged ? ' !high' : ''}</li>`
  })
  return `<ul>${items.join('')}</ul>`
}
