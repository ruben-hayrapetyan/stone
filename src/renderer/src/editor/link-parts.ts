import { WidgetType } from '@codemirror/view'

/** A `#` in a wikilink's label as the editor shows it: ` › ` between a note and its heading (decision 597). */
export class LinkPartBreak extends WidgetType {
  constructor(readonly shown: string) {
    super()
  }

  eq(other: LinkPartBreak): boolean {
    return other.shown === this.shown
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span')
    span.className = 'tok-wikilink__break'
    span.textContent = this.shown
    return span
  }

  // Part of the link, so a click on it follows the link as one on the words beside it does.
  ignoreEvent(): boolean {
    return false
  }
}
