/**
 * The spacer element every block widget hands to CodeMirror.
 *
 * CodeMirror measures a block widget with `getBoundingClientRect()`, and that
 * does not include margins. A `margin: 12px 0` on a table is 24px of layout the
 * height map never learns about, and the error compounds down the page: every
 * click below the table lands lower than it was aimed, and Up shoots to the top
 * of the note because the coordinate it scans back to is one the editor has no
 * block for. So the gap between a block and the prose around it is padding on
 * this shell, and everything with a border, a background or a radius stays on
 * the element inside it.
 */
export function blockShell(inner: HTMLElement, gap: 'tight' | 'wide' = 'tight'): HTMLElement {
  const root = document.createElement('div')
  root.className = gap === 'wide' ? 'cm-block cm-block--wide' : 'cm-block'
  root.appendChild(inner)
  return root
}
