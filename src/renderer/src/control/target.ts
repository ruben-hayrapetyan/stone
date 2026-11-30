/** A target that can't be read, or names nothing or several things: the caller's mistake, not the app's. */
export class TargetError extends Error {}

/** How a terminal command names an element on screen. */
export type Target =
  | { kind: 'ref'; ref: string }
  | { kind: 'text'; text: string; partial: boolean }
  | { kind: 'css'; selector: string }
  | { kind: 'label'; label: string }
  | { kind: 'point'; x: number; y: number }

function nonEmpty(value: string, raw: string): string {
  if (value.trim() === '') throw new TargetError(`The target "${raw}" is empty`)
  return value
}

export function parseTarget(raw: string): Target {
  const value = nonEmpty(raw, raw).trim()
  if (/^e\d+$/.test(value)) return { kind: 'ref', ref: value }

  const point = /^(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)$/.exec(value)
  if (point) return { kind: 'point', x: Number(point[1]), y: Number(point[2]) }

  const prefixed = /^(text|has|css|label)=(.*)$/s.exec(value)
  if (!prefixed) return { kind: 'text', text: value, partial: false }

  const [, prefix, rest] = prefixed
  const body = nonEmpty(rest, raw)
  switch (prefix) {
    case 'css':
      return { kind: 'css', selector: body }
    case 'label':
      return { kind: 'label', label: body }
    default:
      return { kind: 'text', text: body, partial: prefix === 'has' }
  }
}

/** `css=.sidebar__list >> text=Welcome`: each target is looked for inside the one before it. */
export function parseTargetChain(raw: string): Target[] {
  const chain = raw.split(/\s+>>\s+/).map(parseTarget)
  if (chain.length > 1 && chain.some((target) => target.kind === 'point')) {
    throw new TargetError(`A point can only be a target on its own, not part of "${raw}"`)
  }
  return chain
}
