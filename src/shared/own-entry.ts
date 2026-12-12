/**
 * The entry a lookup table holds under a key, and never one the key finds on Object's prototype. A plain object
 * answers `constructor`, `toString` and `__proto__` with functions it inherits, so a code fence named `constructor`
 * read as a known language and threw while the editor built the note, blanking the window (decision 233).
 */
export function ownEntry<T>(table: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined
}
