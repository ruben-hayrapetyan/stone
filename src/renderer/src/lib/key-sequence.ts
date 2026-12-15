/**
 * Shortcuts of two keys pressed one after the other, VS Code's chords such as
 * ⌘K ⌘S (decision 127). Keys arrive here normalised, `Mod+K`, and a pair is the
 * two keys with a space between them, as settings.json stores it.
 *
 * ⌘K keeps opening the palette the moment it is pressed, as the user chose. A
 * first key that runs a command of its own like that still starts its pairs,
 * but only a second key holding ⌘ finishes one: any other key belongs to what
 * the first key opened, a letter to the palette's search. A first key that runs
 * nothing of its own waits, and the key after it is the shortcut's whatever it is.
 */

export interface Bindings<T> {
  /** What each one-key shortcut runs. */
  readonly single: ReadonlyMap<string, T>
  /** What each pair runs, keyed `first second`. */
  readonly pairs: ReadonlyMap<string, T>
  /** Every key that starts a pair. */
  readonly firsts: ReadonlySet<string>
}

/** A first key pressed, waiting for its second. */
export interface Waiting {
  first: string
  /** Whether the first key ran a command of its own, as ⌘K opens the palette. */
  ownRan: boolean
}

export type FirstStep<T> =
  /** No shortcut has the key, so it goes on to the editor or the field. */
  | { kind: 'pass' }
  | { kind: 'run'; command: T }
  /** The key starts a pair; `own` is the command it also runs at once, if it has one. */
  | { kind: 'wait'; own: T | null; waiting: Waiting }

export type SecondStep<T> =
  | { kind: 'run'; command: T }
  | { kind: 'cancel' }
  /** The two keys, which no pair has. */
  | { kind: 'miss'; keys: string }

/** Later entries win a key two commands claim, as the settings list warns. */
export function bindingsOf<T>(entries: Iterable<readonly [string, T]>): Bindings<T> {
  const single = new Map<string, T>()
  const pairs = new Map<string, T>()
  const firsts = new Set<string>()
  for (const [binding, command] of entries) {
    const keys = binding.split(' ').filter(Boolean)
    if (keys.length === 1) single.set(keys[0], command)
    if (keys.length === 2) {
      pairs.set(keys.join(' '), command)
      firsts.add(keys[0])
    }
  }
  return { single, pairs, firsts }
}

/** A key pressed with nothing waiting. */
export function firstKey<T>(bindings: Bindings<T>, key: string): FirstStep<T> {
  const own = bindings.single.get(key) ?? null
  if (bindings.firsts.has(key)) return { kind: 'wait', own, waiting: { first: key, ownRan: own !== null } }
  return own === null ? { kind: 'pass' } : { kind: 'run', command: own }
}

/**
 * The key after a first one. Null when it is not the pair's to take, after a
 * first key that opened something of its own: it is then answered as a key
 * pressed with nothing waiting.
 */
export function secondKey<T>(bindings: Bindings<T>, waiting: Waiting, key: string): SecondStep<T> | null {
  const pair = bindings.pairs.get(`${waiting.first} ${key}`)
  if (waiting.ownRan) return pair !== undefined && holdsMod(key) ? { kind: 'run', command: pair } : null
  if (pair !== undefined) return { kind: 'run', command: pair }
  if (key === 'Escape') return { kind: 'cancel' }
  return { kind: 'miss', keys: `${waiting.first} ${key}` }
}

/** Whether a binding can be pressed at all; a pair after ⌘K cannot when the palette takes its second key. */
export function reachable<T>(binding: string, bindings: Bindings<T>): boolean {
  const [first, second] = binding.split(' ')
  return second === undefined || !bindings.single.has(first) || holdsMod(second)
}

/**
 * The shortcut a native menu shows against a command: one key, since it cannot show a pair, and one that still
 * runs the command; a later command that took the key left the menu showing it against both (decision 167).
 */
export function menuKey<T>(command: T, bindings: string[], table: Bindings<T>): string | undefined {
  return keysThatRun(command, bindings, table).find((binding) => !binding.includes(' '))
}

/**
 * The keys and pairs that still run a command, as the palette, the start page and a tip show them: one a later
 * command took runs that one, and a pair whose second key the palette takes cannot be pressed (decision 675).
 */
export function keysThatRun<T>(command: T, bindings: string[], table: Bindings<T>): string[] {
  return bindings.filter((binding) =>
    binding.includes(' ')
      ? table.pairs.get(binding) === command && reachable(binding, table)
      : table.single.get(binding) === command
  )
}

/** Normalised keys put Mod first. */
const holdsMod = (key: string): boolean => key.startsWith('Mod+')
