type Mermaid = typeof import('mermaid').default

/**
 * A diagram's SVG, with the scratch element Mermaid adds to the page to lay it out taken away again, drawn or not.
 * Left after a diagram that would not parse, it held Mermaid's error graphic on the page's body, outside the app,
 * and opening the manual later slid the whole window up under it (decision 647).
 */
export async function drawMermaid(mermaid: Mermaid, id: string, source: string): Promise<string> {
  try {
    return (await mermaid.render(id, source)).svg
  } finally {
    document.getElementById(`d${id}`)?.remove()
    document.getElementById(id)?.remove()
  }
}
