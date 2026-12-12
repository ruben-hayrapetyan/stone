/**
 * An Evernote note's tasks come in where the note shows them (PROGRESS.md decision 363). Evernote 10 keeps a note's
 * tasks beside its content, as `<task>` elements, and marks each group's place in the content with a `<div>`; the
 * import read only the content, so every task was lost.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { enexTasks, withTasks, type EnexTask } from '../../src/main/enex-tasks'
import { htmlToMarkdown } from '../../src/main/html-markdown'

/** A task as Evernote's export writes one, each element in the order its DTD gives. */
function taskXml(fields: Record<string, string>): string {
  const filled = { taskStatus: 'open', taskFlag: 'false', sortWeight: 'A', taskGroupNoteLevelID: 'g1', ...fields }
  const order = ['title', 'taskStatus', 'inNote', 'taskFlag', 'sortWeight', 'noteLevelID', 'taskGroupNoteLevelID']
  const dated = ['dueDate', 'dueDateUIOption', 'timeZone']
  const xml = [...order, ...dated]
    .filter((name) => name in filled)
    .map((name) => `<${name}>${filled[name as keyof typeof filled]}</${name}>`)
  return `<task>${xml.join('')}<created>20261201T100000Z</created></task>`
}

const task = (fields: Partial<EnexTask>): EnexTask => ({
  title: 'Task',
  done: false,
  group: 'g1',
  order: 'A',
  due: null,
  flagged: false,
  ...fields
})

const markdown = (content: string, tasks: EnexTask[]): string =>
  htmlToMarkdown(withTasks(content, tasks), { evernoteTodos: true })

const place = (id: string): string => `<div style="--en-task-group:true; --en-id:${id};"></div>`

describe('an Evernote note’s tasks (decision 363)', () => {
  it('are read from beside the content, each with its words, state, group, order and flag', () => {
    const book = taskXml({ title: 'Book the ferry', taskFlag: 'true' })
    const pack = taskXml({ title: 'Pack &amp; go', taskStatus: 'completed', sortWeight: 'B' }).replace('g1', 'g2')
    const note = `<title>Trip</title><content>x</content>${book}${pack}`
    expect(enexTasks(note)).toEqual([
      task({ title: 'Book the ferry', flagged: true }),
      task({ title: 'Pack &amp; go', done: true, order: 'B', group: 'g2' })
    ])
  })

  it('are done when Evernote says closed too, open when it says nothing, and never read from the content', () => {
    expect(enexTasks(taskXml({ title: 'x', taskStatus: 'closed' }))[0].done).toBe(true)
    expect(enexTasks('<task></task>')).toEqual([task({ title: '', group: '', order: '' })])
    expect(enexTasks(`<content><![CDATA[${taskXml({ title: 'inner' })}]]></content>`)).toEqual([])
  })

  it('are due on the day, or at the time, of their own time zone', () => {
    const zone = { timeZone: 'America/New_York' }
    expect(enexTasks(taskXml({ title: 'a', dueDate: '20270101T040000Z', ...zone }))[0].due).toBe('2026-12-31')
    const timed = { dueDate: '20261231T153000Z', dueDateUIOption: 'date_time', ...zone }
    expect(enexTasks(taskXml({ title: 'b', ...timed }))[0].due).toBe('2026-12-31T10:30')
  })

  it('are due on the day in UTC when they name no time zone, or one that is not', () => {
    expect(enexTasks(taskXml({ title: 'a', dueDate: '20261231T230000Z' }))[0].due).toBe('2026-12-31')
    expect(enexTasks(taskXml({ title: 'b', dueDate: '20261231T230000Z', timeZone: 'Mars/Base' }))[0].due).toBe(
      '2026-12-31'
    )
  })

  it('come in where the note shows their group, in Evernote’s order, done or open, due and flagged', () => {
    const content = `<en-note><div>Before</div>${place('g1')}<div>After</div></en-note>`
    const book = task({ title: 'Book', order: 'B', due: '2026-12-31', flagged: true })
    const tasks = [book, task({ title: 'Pack', done: true })]
    expect(markdown(content, tasks)).toBe('Before\n\n- [x] Pack\n- [ ] Book @2026-12-31 !high\n\nAfter')
  })

  it('come in at the end when the note shows no place for their group, and a place with none goes', () => {
    const content = `<en-note><div>Text</div>${place('empty')}</en-note>`
    expect(markdown(content, [task({ title: 'Loose', group: 'g9' })])).toBe('Text\n\n- [ ] Loose')
    expect(markdown(content, [])).toBe('Text')
    const unnamed = '<en-note><div style="--en-task-group:true;"></div><div>Text</div></en-note>'
    expect(markdown(unnamed, [task({ title: 'Odd', group: '' })])).toBe('- [ ] Odd\n\nText')
  })
})

describe('an Evernote note’s tasks, for any tasks (decision 363)', () => {
  it('each come in once, and each group in Evernote’s order', () => {
    const anyTask = fc.record({ group: fc.constantFrom('g1', 'g2', 'g3'), order: fc.constantFrom('A', 'B', 'C', 'AB') })
    fc.assert(
      fc.property(fc.array(anyTask, { maxLength: 8 }), fc.subarray(['g1', 'g2']), (picked, shown) => {
        const tasks = picked.map((fields, i) => task({ ...fields, title: `t${i}` }))
        const written = markdown(`<en-note><div>x</div>${shown.map(place).join('<div>y</div>')}</en-note>`, tasks)
        const titles = [...written.matchAll(/^- \[ \] (t\d+)$/gm)].map((line) => line[1])
        expect([...titles].sort()).toEqual(tasks.map((t) => t.title).sort())
        for (const group of ['g1', 'g2', 'g3']) {
          const ordered = titles.map((title) => tasks[Number(title.slice(1))]).filter((t) => t.group === group)
          expect(ordered.map((t) => t.order)).toEqual(ordered.map((t) => t.order).sort())
        }
      })
    )
  })
})
