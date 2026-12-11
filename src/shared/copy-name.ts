/**
 * The name a duplicated note is given, before the vault adds a number to keep
 * it free. A copy of "Plan copy" was "Plan copy copy"; as in VS Code and the
 * Finder, it is now one more copy of "Plan", which the vault numbers
 * "Plan copy 2" (decision 185).
 */
export function copyName(name: string): string {
  const copied = /^(.+) copy(?: \d+)?$/.exec(name)
  return `${copied ? copied[1] : name} copy`
}
