/** Overlap-free graph/grid layout powered by @dagrejs/dagre. */
import dagre from '@dagrejs/dagre'

export interface LayoutNode {
  id: string
  w: number
  h: number
}

export interface LayoutEdge {
  from: string
  to: string
}

export interface LayoutPoint {
  x: number
  y: number
}

/** Computes top-left positions for nodes and edges with no overlapping boxes. */
export function layoutBoxes(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  opts: { rankdir?: 'LR' | 'TB'; nodesep?: number; ranksep?: number; margin?: number } = {},
): Map<string, LayoutPoint> {
  const out = new Map<string, LayoutPoint>()
  if (nodes.length === 0) return out

  const nodesep = opts.nodesep ?? 56
  const ranksep = opts.ranksep ?? 88
  const margin = opts.margin ?? 40

  const g = new dagre.graphlib.Graph({ multigraph: false })
  g.setGraph({
    rankdir: opts.rankdir ?? 'LR',
    nodesep,
    ranksep,
    marginx: margin,
    marginy: margin,
  })
  g.setDefaultEdgeLabel(() => ({}))

  const ids = new Set<string>()
  for (const n of nodes) {
    ids.add(n.id)
    g.setNode(n.id, { width: Math.max(40, n.w), height: Math.max(32, n.h) })
  }

  const seenEdges = new Set<string>()
  for (const e of edges) {
    if (e.from === e.to || !ids.has(e.from) || !ids.has(e.to)) continue
    const key = `${e.from}\0${e.to}`
    if (seenEdges.has(key)) continue
    seenEdges.add(key)
    g.setEdge(e.from, e.to)
  }

  dagre.layout(g)

  for (const n of nodes) {
    const pos = g.node(n.id)
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
      out.set(n.id, {
        x: Math.round(pos.x - n.w / 2),
        y: Math.round(pos.y - n.h / 2),
      })
    } else {
      out.set(n.id, { x: margin, y: margin })
    }
  }

  // Safeguard: resolve any residual overlaps deterministically (e.g. edge cases in dagre).
  const gap = 24
  const placed: { id: string; x: number; y: number; w: number; h: number }[] = nodes
    .map((n) => {
      const p = out.get(n.id) ?? { x: margin, y: margin }
      return { id: n.id, x: p.x, y: p.y, w: n.w, h: n.h }
    })
    .sort((a, b) => a.x - b.x || a.y - b.y)

  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i]
      const b = placed[j]
      const overlapX = a.x < b.x + b.w + gap && a.x + a.w + gap > b.x
      const overlapY = a.y < b.y + b.h + gap && a.y + a.h + gap > b.y
      if (overlapX && overlapY) {
        b.y = a.y + a.h + gap
      }
    }
  }

  for (const p of placed) out.set(p.id, { x: p.x, y: p.y })
  return out
}

/** Deterministic grid layout for independent API cards (when there are no edges). */
export function layoutGrid(nodes: LayoutNode[], gapX = 48, gapY = 48, maxRowWidth = 1320): Map<string, LayoutPoint> {
  const out = new Map<string, LayoutPoint>()
  let x = 0
  let y = 0
  let rowH = 0
  for (const n of nodes) {
    if (x > 0 && x + n.w > maxRowWidth) {
      x = 0
      y += rowH + gapY
      rowH = 0
    }
    out.set(n.id, { x, y })
    x += n.w + gapX
    rowH = Math.max(rowH, n.h)
  }
  return out
}
