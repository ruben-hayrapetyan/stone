import { useMemo, type ReactNode } from 'react'
import { recentForStart, starredForStart, startSections, todayForStart, type StartRow } from '@shared/start-page'
import { useStone } from '../store'
import { COMMANDS, commandLabel } from '../commands'
import { keysShown } from '../shown-keys'
import { formatChord } from '../lib/keys'
import { useNow, useToday } from '../lib/use-clock'
import { recentNotes } from '../recents'
import { treeLabel } from '../lib/tree-label'
import { TaskRow } from './TaskRow'
import { IconCalendar, IconClock, IconStar } from '../ui/icons'
import '../styles/start.css'

/** The ways to start, by command, so each shows the key it is bound to now. */
const START_ACTIONS: { id: string; label: string }[] = [
  { id: 'new-note', label: 'New note' },
  { id: 'palette', label: 'Search or jump to…' },
  { id: 'open-recent-vault', label: 'Open another vault…' },
  { id: 'open-folder', label: 'Open a folder…' }
]

/** Keys worth learning early, shown once along the foot of the page. */
const HINTS: { id: string; label: string }[] = [
  { id: 'go-to-file', label: 'Go to a file' },
  { id: 'toggle-terminal', label: 'Terminal' },
  { id: 'split', label: 'Split' },
  { id: 'settings', label: 'Settings' }
]

function useKeyFor(): (id: string) => string | null {
  const keybindings = useStone((s) => s.settings?.keybindings)
  return (id) => {
    const command = COMMANDS.find((c) => c.id === id)
    const [chord] = command ? keysShown(command, keybindings ?? {}) : []
    return chord ? formatChord(chord) : null
  }
}

const run = (id: string): void => void COMMANDS.find((c) => c.id === id)?.run({ query: '' })

/**
 * What an editor pane shows with nothing open (decision 108): ways to start,
 * the notes worked on lately, what is waiting today and the starred notes.
 */
export function StartPage() {
  const indexed = useStone((s) => s.notes)
  // Named as the tree and the tabs name them, so a note is the same thing everywhere.
  const notes = useMemo(() => indexed.map((note) => ({ ...note, title: treeLabel(note.relPath) })), [indexed])
  const tasks = useStone((s) => s.tasks)
  const favorites = useStone((s) => s.settings?.favorites)
  // With no other vault opened yet, "Open another vault…" led to an empty list (decision 171).
  const anotherVault = useStone((s) => (s.settings?.recentVaults ?? []).some((path) => path !== s.vaultPath))
  const keyFor = useKeyFor()

  // Notes and tasks change whenever the vault does, which also covers the
  // moment a note is closed and this page comes back with it at the top.
  const now = useNow()
  const recent = useMemo(() => recentForStart(recentNotes(), notes, now), [notes, now])
  const day = useToday()
  const waiting = useMemo(() => todayForStart(tasks, notes, day), [tasks, notes, day])
  const starred = useMemo(() => starredForStart(favorites ?? [], notes), [favorites, notes])
  const show = startSections({
    notes: notes.length,
    recent: recent.length,
    tasks: waiting.tasks.length,
    todayNotes: waiting.notes.length,
    starred: starred.length
  })

  const hints = HINTS.flatMap((hint) => {
    const key = keyFor(hint.id)
    return key ? [{ ...hint, key }] : []
  })

  return (
    <div className="start">
      <div className={`start__inner${show.today || show.starred ? '' : ' start__inner--single'}`}>
        <div className="start__column">
          <Section name="start" title="Start">
            {START_ACTIONS.map((action) => {
              const command = COMMANDS.find((c) => c.id === action.id)
              if (!command || (action.id === 'open-recent-vault' && !anotherVault)) return null
              const Icon = command.icon
              const key = keyFor(action.id)
              return (
                <button
                  key={action.id}
                  type="button"
                  className="start__action"
                  title={commandLabel(command, { query: '' })}
                  onClick={() => run(action.id)}
                >
                  {Icon && <Icon size={14} />}
                  <span className="start__action-label">{action.label}</span>
                  {key && <kbd className="start__key">{key}</kbd>}
                </button>
              )
            })}
          </Section>

          {show.welcome && (
            <div className="start__welcome">
              <p>
                This folder has no notes yet. Start writing here, or open the folder you meant to work in.
              </p>
            </div>
          )}

          {show.recent && (
            <Section name="recent" title="Recent" icon={<IconClock size={13} />}>
              {recent.map((row) => (
                <NoteRow key={row.relPath} row={row} meta={row.when} />
              ))}
            </Section>
          )}
        </div>

        {(show.today || show.starred) && (
          <div className="start__column">
            {show.today && (
              <Section name="today" title="Today" icon={<IconCalendar size={13} />}>
                {waiting.notes.map((row) => (
                  <NoteRow key={row.relPath} row={row} />
                ))}
                {waiting.tasks.map((task) => (
                  <div key={task.id} className="start__task">
                    <TaskRow task={task} />
                  </div>
                ))}
              </Section>
            )}

            {show.starred && (
              <Section name="starred" title="Starred" icon={<IconStar size={13} />}>
                {starred.map((row) => (
                  <NoteRow key={row.relPath} row={row} />
                ))}
              </Section>
            )}
          </div>
        )}
      </div>

      {hints.length > 0 && (
        <p className="start__hints">
          {hints.map((hint) => (
            <span key={hint.id}>
              {hint.label} <kbd className="start__key">{hint.key}</kbd>
            </span>
          ))}
        </p>
      )}
    </div>
  )
}

function Section({ name, title, icon, children }: { name: string; title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="start__section" data-section={name}>
      <h2 className="start__heading">
        {icon}
        {title}
      </h2>
      <div className="start__rows">{children}</div>
    </section>
  )
}

function NoteRow({ row, meta }: { row: StartRow; meta?: string }) {
  const openNote = useStone((s) => s.openNote)
  return (
    <button type="button" className="start__row" onClick={() => void openNote(row.relPath)}>
      <span className="start__title">{row.title}</span>
      {row.folder && <span className="start__folder">{row.folder}</span>}
      {meta && <span className="start__when">{meta}</span>}
    </button>
  )
}
