/**
 * What is on screen, as an outline an agent can read and point at.
 *
 * Every line gets a reference (`e12`), written onto the element as `data-ctl`
 * so a later command can find the same element again. React attaches its
 * handlers at the root, so a clickable `div` can't be told from a plain one by
 * its listeners; a pointer cursor that its parent doesn't share is the signal
 * used instead.
 */
import { formatNode, type SnapshotNode } from './format'
import { isScrolledAway } from './hit'
import { TargetError, type Target } from './target'

const INTERACTIVE_ROLES = new Set([
  'button', 'link', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'treeitem', 'option',
  'checkbox', 'radio', 'switch', 'textbox', 'combobox', 'searchbox', 'slider', 'spinbutton'
])
const CONTAINER_ROLES = new Set([
  'dialog', 'alertdialog', 'menu', 'listbox', 'tree', 'tablist', 'toolbar', 'alert', 'status', 'tooltip'
])
const STATE_CLASS = /(?:^|[-_])(active|selected|open|current|dragging|over|dirty|preview)$/

function isDisplayed(el: Element): boolean {
  const style = getComputedStyle(el)
  return style.display !== 'none'
}

function hasBox(el: Element): boolean {
  const rect = el.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

function isShown(el: Element): boolean {
  const style = getComputedStyle(el)
  return style.visibility !== 'hidden' && style.opacity !== '0' && hasBox(el)
}

function roleOf(el: HTMLElement): string | null {
  const explicit = el.getAttribute('role')
  if (explicit) return explicit
  if (el.classList.contains('cm-content')) return 'editor'
  switch (el.tagName) {
    case 'BUTTON':
      return 'button'
    case 'A':
      return el.hasAttribute('href') ? 'link' : null
    case 'INPUT': {
      const type = (el as HTMLInputElement).type
      return type === 'checkbox' || type === 'radio' ? type : type === 'hidden' ? null : 'textbox'
    }
    case 'TEXTAREA':
      return 'textbox'
    case 'SELECT':
      return 'combobox'
    case 'DIALOG':
      return 'dialog'
    case 'H1':
    case 'H2':
    case 'H3':
    case 'H4':
      return 'heading'
  }
  if (el.isContentEditable && el.getAttribute('contenteditable') !== null) return 'textbox'
  if (el.draggable) return 'draggable'
  const cursor = getComputedStyle(el).cursor
  const parentCursor = el.parentElement ? getComputedStyle(el.parentElement).cursor : ''
  if (cursor === 'pointer' && parentCursor !== 'pointer') return 'clickable'
  return null
}

function ownText(el: Element): string {
  let text = ''
  for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) text += child.textContent ?? ''
  }
  return text.replace(/\s+/g, ' ').trim()
}

function labelOf(el: HTMLElement): string {
  return (
    el.getAttribute('aria-label') ??
    el.getAttribute('title') ??
    el.getAttribute('data-tip') ??
    (el as HTMLInputElement).placeholder ??
    ''
  ).trim()
}

/** Whether a text node can be seen: every element from it up to `root` is drawn and not transparent. */
function textIsVisible(node: Node, root: HTMLElement): boolean {
  const parent = node.parentElement
  if (!parent || !hasBox(parent)) return false
  for (let el: HTMLElement | null = parent; el && el !== root.parentElement; el = el.parentElement) {
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.opacity === '0') return false
  }
  return true
}

/**
 * The visible text inside `el` that no nested line of the snapshot already
 * shows. `innerText` would include text kept invisible until hover.
 */
function visibleText(el: HTMLElement): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  let text = ''
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const owner = node.parentElement?.closest('[data-ctl]') ?? null
    if ((owner === el || owner === null || !el.contains(owner)) && textIsVisible(node, el)) text += ` ${node.textContent ?? ''}`
  }
  return text.replace(/\s+/g, ' ').trim()
}

function tipOf(el: HTMLElement): string {
  return (el.getAttribute('data-tip') ?? el.getAttribute('title') ?? '').trim()
}

/** A screen reader's order: an explicit label, then what is visibly written, then the tooltip. */
function nameOf(el: HTMLElement, role: string): string {
  const ariaLabel = el.getAttribute('aria-label')?.trim()
  if (ariaLabel) return ariaLabel
  if (role === 'editor') return (el.textContent ?? '').split('\n')[0].slice(0, 60)
  if (role === 'textbox' || role === 'combobox') return (el as HTMLInputElement).placeholder || tipOf(el)
  return visibleText(el) || tipOf(el)
}

function statesOf(el: HTMLElement, role: string): string[] {
  const states: string[] = []
  const aria = (name: string): string | null => el.getAttribute(`aria-${name}`)
  if (aria('selected') === 'true') states.push('selected')
  if (aria('expanded') === 'true') states.push('expanded')
  if (aria('expanded') === 'false') states.push('collapsed')
  if (aria('checked') === 'true' || (el as HTMLInputElement).checked) states.push('checked')
  if (aria('pressed') === 'true') states.push('pressed')
  if (aria('disabled') === 'true' || (el as HTMLButtonElement).disabled) states.push('disabled')
  if (el.draggable && role !== 'draggable') states.push('draggable')
  if (document.activeElement === el) states.push('focused')
  for (const token of el.classList) {
    const match = STATE_CLASS.exec(token)
    if (match && !states.includes(match[1])) states.push(match[1])
  }
  const tip = tipOf(el)
  if (tip && tip !== nameOf(el, role)) states.push(`tip: ${JSON.stringify(tip)}`)
  if (role === 'textbox' && 'value' in el) states.push(`value: ${JSON.stringify((el as HTMLInputElement).value)}`)
  if (role === 'editor') states.push(`${el.querySelectorAll('.cm-line').length} lines`)
  if (isScrolledAway(el)) states.push('offscreen')
  return states
}

interface WalkOptions {
  interactiveOnly: boolean
}

/**
 * Never reset while the page lives, so an element keeps its reference across
 * snapshots and a reference is never handed to a different element.
 */
let refCount = 0

function refFor(el: HTMLElement): string {
  const ref = el.dataset.ctl ?? `e${++refCount}`
  el.setAttribute('data-ctl', ref)
  return ref
}

let emitted = new Set<Element>()

function walk(el: HTMLElement, depth: number, insideControl: boolean, options: WalkOptions, out: SnapshotNode[]): boolean {
  if (!isDisplayed(el)) return false
  const role = roleOf(el)
  const isControl = role !== null && (INTERACTIVE_ROLES.has(role) || ['editor', 'clickable', 'draggable'].includes(role))
  const isContainer = role !== null && (CONTAINER_ROLES.has(role) || role === 'heading')
  const text = ownText(el)
  const isText = !insideControl && !isControl && !isContainer && text !== '' && !options.interactiveOnly
  const emit = isShown(el) && (isControl || isContainer || isText)

  const index = out.length
  if (emit) out.push({ role: isText ? 'text' : role!, name: '', states: [], depth })

  let emittedInside = false
  const childDepth = emit ? depth + 1 : depth
  for (const child of el.children) {
    if (child instanceof HTMLElement && walk(child, childDepth, insideControl || isControl, options, out)) {
      emittedInside = true
    }
  }
  if (!emit) return emittedInside

  const node = out[index]
  node.ref = refFor(el)
  emitted.add(el)
  node.name = isText ? text : nameOf(el, node.role)
  node.states = isText ? [] : statesOf(el, node.role)
  return true
}

export function snapshot(options: WalkOptions & { root?: Element }): string {
  const root = (options.root ?? document.body) as HTMLElement
  emitted = new Set()
  const out: SnapshotNode[] = []
  walk(root, 0, false, options, out)
  // What this snapshot no longer shows loses its reference, so an old one can't reach a hidden element.
  for (const el of root.querySelectorAll('[data-ctl]')) if (!emitted.has(el)) el.removeAttribute('data-ctl')
  return out.map(formatNode).join('\n')
}

function normalised(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function matchesText(el: HTMLElement, text: string, partial: boolean): boolean {
  const candidates = [normalised(el.innerText ?? ''), labelOf(el)]
  return candidates.some((c) => c !== '' && (partial ? c.includes(text) : c === text))
}

/** The deepest visible elements a target names, inside `scope`. */
function find(scope: ParentNode, target: Target): HTMLElement[] {
  switch (target.kind) {
    case 'ref': {
      const el = scope.querySelector<HTMLElement>(`[data-ctl="${target.ref}"]`)
      if (!el) throw new TargetError(`No element ${target.ref}: run snapshot again, the screen has changed`)
      return [el]
    }
    case 'css':
      return [...scope.querySelectorAll<HTMLElement>(target.selector)].filter(isShown)
    case 'label':
      return [...scope.querySelectorAll<HTMLElement>('*')].filter((el) => labelOf(el) === target.label && isShown(el))
    case 'text': {
      const all = [...scope.querySelectorAll<HTMLElement>('*')].filter(
        (el) => matchesText(el, target.text, target.partial) && isShown(el)
      )
      return all.filter((el) => !all.some((other) => other !== el && el.contains(other)))
    }
    case 'point':
      return []
  }
}

/** One snapshot line for an element, giving it a reference if it has none. */
export function describeElement(el: HTMLElement): string {
  const ref = refFor(el)
  const role = roleOf(el) ?? el.tagName.toLowerCase()
  return formatNode({ ref, role, name: nameOf(el, role), states: [], depth: 1 })
}

/** Resolve a chain of targets to exactly one element, or say why not. */
export function resolve(chain: Target[]): HTMLElement {
  let scopes: ParentNode[] = [document]
  let found: HTMLElement[] = []
  for (const target of chain) {
    found = scopes.flatMap((scope) => find(scope, target))
    scopes = found
  }
  const label = chain.map((t) => JSON.stringify(t)).join(' >> ')
  if (found.length === 0) throw new TargetError(`No element matches ${label}`)
  if (found.length > 1) {
    const listed = found.slice(0, 8).map(describeElement).join('\n')
    throw new TargetError(`The target matches ${found.length} elements; name one by its reference:\n${listed}`)
  }
  return found[0]
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Where an element is, scrolled into view first if it is not. */
export function boxOf(el: HTMLElement): Box {
  let rect = el.getBoundingClientRect()
  if (rect.top < 0 || rect.bottom > innerHeight || rect.left < 0 || rect.right > innerWidth) {
    el.scrollIntoView({ block: 'center', inline: 'nearest' })
    rect = el.getBoundingClientRect()
  }
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
}
