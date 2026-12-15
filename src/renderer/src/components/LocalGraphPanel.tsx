import { useEffect } from 'react'
import type { GraphData } from '@shared/types'
import { treeLabel } from '../lib/tree-label'
import { RING_MOST, ringNodes } from '../lib/graph-ring'
import { useStone } from '../store'

/** How far out the graph reaches, in links; one at first, as Obsidian's local graph starts (decision 653). */
const DEPTHS = [1, 2, 3]

/**
 * The neighbourhood of the open note, laid out on a small circle rather than
 * simulated. At the sizes a side panel allows, a force layout spends its time
 * settling into what a ring would have given immediately.
 */
export function LocalGraphPanel() {
  const graph = useStone((s) => s.localGraph)
  const depth = useStone((s) => s.localGraphDepth)
  const relPath = useStone((s) => s.activeRelPath)
  const openNote = useStone((s) => s.openNote)
  const loadLocalGraph = useStone((s) => s.loadLocalGraph)
  const setLocalGraphDepth = useStone((s) => s.setLocalGraphDepth)

  useEffect(() => {
    void loadLocalGraph()
  }, [relPath, depth, loadLocalGraph])

  return (
    <>
      <div className="localgraph-depth" role="group" aria-label="Depth">
        <span className="localgraph-depth__label">Depth</span>
        {DEPTHS.map((n) => (
          <button
            key={n}
            type="button"
            className="localgraph-depth__step"
            aria-pressed={n === depth}
            title={n === 1 ? 'Notes one link away' : `Notes up to ${n} links away`}
            onClick={() => setLocalGraphDepth(n)}
          >
            {n}
          </button>
        ))}
      </div>
      {!graph || graph.nodes.length <= 1 ? (
        <p className="panel__empty">This note has no links yet.</p>
      ) : (
        <GraphRing graph={graph} centre={relPath} onOpen={(p) => void openNote(p)} />
      )}
    </>
  )
}

function GraphRing({
  graph,
  centre,
  onOpen
}: {
  graph: GraphData
  centre: string | null
  onOpen: (relPath: string) => void
}) {
  const size = 240
  const middle = size / 2
  const { shown: others, more } = ringNodes(graph, centre ?? '', RING_MOST)
  const radius = others.length > 8 ? 92 : 74

  const position = new Map<string, { x: number; y: number }>()
  if (centre) position.set(centre, { x: middle, y: middle })
  others.forEach((node, index) => {
    const angle = (index / others.length) * Math.PI * 2 - Math.PI / 2
    position.set(node.relPath, {
      x: middle + Math.cos(angle) * radius,
      y: middle + Math.sin(angle) * radius
    })
  })

  return (
    <>
      <svg className="localgraph" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Local graph">
        {graph.edges.map((edge, index) => {
          const a = position.get(edge.source)
          const b = position.get(edge.target)
          if (!a || !b) return null
          return <line key={index} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="localgraph__edge" />
        })}
        {graph.nodes.map((node) => {
          const point = position.get(node.relPath)
          if (!point) return null
          const isCentre = node.relPath === centre
          const label = treeLabel(node.relPath)
          return (
            <g
              key={node.relPath}
              className={`localgraph__node ${isCentre ? 'localgraph__node--centre' : ''}`}
              onClick={() => !isCentre && onOpen(node.relPath)}
            >
              <circle cx={point.x} cy={point.y} r={isCentre ? 7 : 4.5} />
              <title>{node.relPath.replace(/\.md$/i, '')}</title>
              <text x={point.x} y={point.y + (isCentre ? 20 : 16)} textAnchor="middle">
                {label.length > 16 ? `${label.slice(0, 15)}…` : label}
              </text>
            </g>
          )
        })}
      </svg>
      {more > 0 && (
        <p className="localgraph__more">{more === 1 ? '1 more note' : `${more} more notes`} not shown</p>
      )}
    </>
  )
}
