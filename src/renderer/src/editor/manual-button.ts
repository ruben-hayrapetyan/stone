import { useStone } from '../store'

/**
 * The button under a block that will not draw, opening the manual where that kind of block is explained. What is
 * wanted right after reading why a block failed is its grammar, every time, so the box carries the way to it, opened
 * at the block's own section rather than at the top of a long topic.
 */
export function manualButton(label: string, topic: string, section: string | null): HTMLButtonElement {
  const help = document.createElement('button')
  help.type = 'button'
  help.className = 'viz__help'
  help.textContent = label
  help.addEventListener('mousedown', (event) => {
    // On mousedown, and swallowed: a click that first moved the caret into
    // the fence would replace this box with the source it is explaining.
    event.preventDefault()
    event.stopPropagation()
    useStone.getState().openDocs(topic, section)
  })
  return help
}
