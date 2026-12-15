import type { Text } from '@codemirror/state'
import { WidgetType, type EditorView } from '@codemirror/view'
import { calloutRuns } from './line-facts'

/**
 * The quote or callout a block drawn in place of its lines stands in: a table (third audit, editor 6), a figure or a
 * code block's run bar (decision 664). Its lines are drawn as the block, so the quote's bar or the callout's tint
 * they would have had is drawn around it.
 */
export interface QuoteFrame {
  /** The callout's kind, or null in a quote. */
  callout: string | null
  /** Whether the block ends the callout, whose tint then rounds off under it. */
  last: boolean
}

/** The frame of a block on lines `fromLine` to `toLine`, `depth` quotes deep, or null for one in prose. */
export function quoteFrame(doc: Text, fromLine: number, toLine: number, depth: number): QuoteFrame | null {
  if (depth === 0) return null
  const callout = calloutRuns(doc).find((run) => run.depth === depth && run.start < fromLine && run.end >= toLine)
  return { callout: callout?.kind ?? null, last: callout?.end === toLine }
}

export function frameClasses(frame: QuoteFrame): string[] {
  if (frame.callout === null) return ['cm-block--quote']
  return ['cm-block--callout', `tok-callout-${frame.callout}`, ...(frame.last ? ['cm-block--callout-last'] : [])]
}

/** A block widget drawn in the frame of the quote or callout its lines are in, its own drawing left as it is. */
export class FramedWidget extends WidgetType {
  constructor(
    readonly inner: WidgetType,
    readonly frame: QuoteFrame
  ) {
    super()
  }

  eq(other: FramedWidget): boolean {
    return (
      other.inner.constructor === this.inner.constructor &&
      JSON.stringify(other.frame) === JSON.stringify(this.frame) &&
      this.inner.eq(other.inner)
    )
  }

  toDOM(view: EditorView): HTMLElement {
    const dom = this.inner.toDOM(view)
    dom.classList.add(...frameClasses(this.frame))
    return dom
  }

  get estimatedHeight(): number {
    return this.inner.estimatedHeight
  }

  ignoreEvent(event: Event): boolean {
    return this.inner.ignoreEvent(event)
  }

  destroy(dom: HTMLElement): void {
    this.inner.destroy(dom)
  }
}

/** `widget` in the frame of the quote or callout its lines are in, or as it is in prose. */
export function framed(widget: WidgetType, frame: QuoteFrame | null): WidgetType {
  return frame ? new FramedWidget(widget, frame) : widget
}
