/**
 * A list item that starts with a checkbox, in HTML taken in by the clipper or an import (PROGRESS.md decision 381).
 * GitHub and most sites draw a task list so, and the checkbox was dropped, so `- [x] Ship it` came in as a plain
 * item, `-  Ship it`, and whether it was done was lost.
 */
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a list item that starts with a checkbox, taken from HTML (decision 381)', () => {
  it('comes in as a task, done when the box is ticked', () => {
    const html =
      '<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" disabled checked> Done ' +
      'thing</li><li class="task-list-item"><input type="checkbox" class="task-list-item-checkbox" disabled=""> ' +
      'Open thing</li></ul>'
    expect(htmlToMarkdown(html)).toBe('- [x] Done thing\n- [ ] Open thing')
  })

  it('is found inside the label or paragraph a page wraps it in, its tick written any way', () => {
    const html =
      '<ol><li><p><label><input checked="checked" type=checkbox>One</label></p></li><li><input data-checked="true" ' +
      'type=\'checkbox\'>Two<ul><li><input type="CHECKBOX" checked/>Three</li></ul></li></ol>'
    // An item holding a paragraph makes the list loose, so a blank line parts them, as before.
    expect(htmlToMarkdown(html)).toBe('1. [x] One\n\n2. [ ] Two\n   - [x] Three')
  })

  it('is no task when the box is not first in the item, or is no checkbox', () => {
    expect(htmlToMarkdown('<ul><li>Agree <input type="checkbox"></li><li><input type="text"> Name</li></ul>')).toBe(
      '- Agree\n- Name'
    )
  })
})
