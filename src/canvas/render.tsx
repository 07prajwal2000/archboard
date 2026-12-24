/** SVG for every element. Used both on the canvas and for export, so no foreignObject and no event handlers. */
import { getStroke } from 'perfect-freehand'
import { memo, useContext } from 'react'
import { useStore } from '../core/store'
import type { ArrowHead, DrawElement, Element, ImageElement, LineElement, Point, ShapeElement, Style } from '../core/types'
import { defOf, drawPoints, fit, isLine, labelOf, type Label } from './box'
import { add, dist, lerp, unit } from './geometry'
import type { Route } from './line'
import { headSize, lineLabel } from './route'
import { ExportTheme, themeDiagram } from './theme'

const paint = (c: string) => (c === 'auto' ? 'var(--color-ink)' : c)
const stroked = (s: Style) => ({
  stroke: paint(s.stroke), strokeWidth: s.strokeWidth,
  strokeDasharray: s.dash === 'dashed' ? `${s.strokeWidth * 4} ${s.strokeWidth * 3}` : s.dash === 'dotted' ? `0 ${s.strokeWidth * 2.5}` : undefined,
  strokeLinecap: s.dash === 'dotted' ? ('round' as const) : undefined,
})
/** Text keeps the theme color when the outline is hidden. */
export const textColor = (s: Style) => (s.stroke === 'none' ? 'var(--color-ink)' : paint(s.stroke))

/** A note's ink does not follow the theme, because its paper does not. */
export const inkOf = (e: Element) =>
  e.type === 'note' && (e.style.stroke === 'auto' || e.style.stroke === 'none') ? 'var(--color-note-ink)' : textColor(e.style)

export function Text({ label, color }: { label: Label; color: string }) {
  const { align, maxWidth, style, lh, baseline } = label
  const x = label.x + (align === 'center' ? maxWidth / 2 : align === 'right' ? maxWidth : 0)
  return (
    <text
      fontFamily={`var(--font-${style.font})`} fontSize={style.fontSize} fill={color} textRendering="geometricPrecision"
      textAnchor={align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start'} style={{ whiteSpace: 'pre' }}
    >
      {label.lines.map((line, i) => <tspan key={i} x={x} y={label.y + i * lh + baseline}>{line}</tspan>)}
    </text>
  )
}

export interface ElementViewProps {
  el: Element
  /** Where a line runs. The same object as long as nothing changed, so a line re-renders only when it moves. */
  route?: Route
  /** Its text is being edited on top, so leave it out. */
  editing?: boolean
  faded?: boolean
}

export const ElementView = memo(function ElementView({ el: raw, route, editing, faded }: ElementViewProps) {
  const dim = faded ? 0.25 : 1
  if (isLine(raw)) return route && <Line el={raw} route={route} dim={dim} />
  const el = fit(raw), s = el.style, { x, y, w, h } = el
  const spin = el.angle ? `rotate(${(el.angle * 180) / Math.PI} ${x + w / 2} ${y + h / 2})` : undefined
  const def = defOf(el)
  if (def) {
    // Structured shapes apply their own style, opacity included.
    if (editing && def.Editor) return null
    return <g transform={`${spin ?? ''} translate(${x} ${y})`} opacity={dim}><def.Render el={el} /></g>
  }
  const label = editing ? null : labelOf(raw)
  return (
    <g transform={spin} opacity={s.opacity * dim}>
      <Body el={el} />
      {label && !!label.lines.join('') && <Text label={label} color={el.type === 'frame' ? 'var(--color-muted)' : inkOf(el)} />}
    </g>
  )
})

function Body({ el }: { el: Element }) {
  const { x, y, w, h, style: s } = el
  const look = { fill: paint(s.fill), ...stroked(s) }
  switch (el.type) {
    case 'text': return null
    case 'draw': return <Freehand el={el} />
    case 'image': return <Picture el={el} />
    case 'note': return <Note el={el} />
    case 'ellipse': return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} {...look} />
    case 'diamond': return <polygon points={`${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}`} strokeLinejoin="round" {...look} />
    case 'frame': return <rect x={x} y={y} width={w} height={h} rx={s.radius} {...look} stroke={s.stroke === 'auto' ? 'var(--color-muted)' : s.stroke} />
    default: return <rect x={x} y={y} width={w} height={h} rx={Math.min(s.radius, w / 2, h / 2)} {...look} />
  }
}

/** Flat paper with a folded bottom-right corner. No outline; the fold is no larger than the text padding. */
function Note({ el }: { el: ShapeElement }) {
  const { x, y, w, h, style: s } = el
  const r = Math.min(2, w / 2, h / 2), f = Math.min(12, w / 4, h / 4), right = x + w, bottom = y + h
  const fill = s.fill === 'none' || s.fill === 'auto' ? 'var(--color-note-yellow)' : s.fill
  const fold = `M${right - f} ${bottom}V${bottom - f}H${right}Z`
  return (
    <>
      <path d={`M${x + r} ${y}H${right - r}Q${right} ${y} ${right} ${y + r}V${bottom - f}L${right - f} ${bottom}H${x + r}Q${x} ${bottom} ${x} ${bottom - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`} fill={fill} />
      {/* The same paper, shaded: works for any fill and in any SVG viewer. */}
      <path d={fold} fill={fill} />
      <path d={fold} fill="var(--color-note-ink)" fillOpacity={0.16} />
    </>
  )
}

function Picture({ el }: { el: ImageElement }) {
  const file = useStore((s) => s.doc.files[el.fileId])
  const live = useStore((s) => s.theme), theme = useContext(ExportTheme) ?? live
  const { x, y, w, h } = el
  if (!file) return <rect x={x} y={y} width={w} height={h} fill="var(--color-raised)" stroke="var(--color-line)" />
  return <image href={el.mermaid === undefined ? file.dataUrl : themeDiagram(file.dataUrl, theme, el.style)} x={x} y={y} width={w} height={h} preserveAspectRatio="none" />
}

function Freehand({ el }: { el: DrawElement }) {
  const pen = el.pressures.length === el.points.length && el.points.length > 0
  const ring = getStroke(drawPoints(el).map((p, i) => (pen ? [...p, el.pressures[i]] : p)), {
    size: el.style.strokeWidth * 2.5, thinning: 0.4, smoothing: 0.5, streamline: 0.4, simulatePressure: !pen, last: true,
  }) as Point[]
  if (!ring.length) return null
  // Curving through midpoints hides the polygon's corners at high zoom.
  const at = (p: Point) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`
  const d = ring.map((p, i) => `Q${at(p)} ${at(lerp(p, ring[(i + 1) % ring.length], 0.5))}`).join('')
  return <path d={`M${at(lerp(ring.at(-1)!, ring[0], 0.5))}${d}Z`} fill={textColor(el.style)} />
}

// ---- lines ----

function Line({ el, route, dim }: { el: LineElement; route: Route; dim: number }) {
  const s = el.style, size = headSize(el)
  const start = head(el.startHead, route.pts[0], route.dirs[0], size), end = head(el.endHead, route.pts.at(-1)!, route.dirs[1], size)
  return (
    <g opacity={s.opacity * dim} fill="none">
      <path d={linePath(route, start.trim, end.trim, el.routing === 'elbow' ? s.radius : 0)} {...stroked(s)} strokeLinejoin="round" />
      {[start, end].map((h, i) => h.d && (
        <path key={i} d={h.d} fill={h.solid ? paint(s.stroke) : 'none'} stroke={paint(s.stroke)} strokeWidth={s.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </g>
  )
}

/** Drawn after all elements: the backing has to cover every line that passes under the text, not only its own. */
export const LineLabel = memo(function LineLabel({ el, route, editing, faded }: { el: LineElement; route: Route; editing?: boolean; faded?: boolean }) {
  if (!el.text && !editing) return null
  const l = lineLabel(el, route.mid)
  return (
    <g opacity={faded ? 0.25 : 1}>
      <rect x={l.x - 4} y={l.y - 1} width={l.w + 8} height={l.h + 2} rx={3} fill="var(--color-canvas)" />
      {!editing && <g opacity={el.style.opacity}><Text label={{ ...l, x: route.mid[0] - l.maxWidth / 2 }} color={textColor(el.style)} /></g>}
    </g>
  )
})

const pt = (p: Point) => `${+p[0].toFixed(2)} ${+p[1].toFixed(2)}`

/** SVG path of a route. Trims stop the stroke short of solid or hollow heads; radius rounds the corners. */
export function linePath({ pts, cubics }: Route, trimStart = 0, trimEnd = 0, radius = 0): string {
  const cut = (tip: Point, next: Point, by: number) => add(tip, unit(tip, next), Math.min(by, dist(tip, next) * 0.9))
  if (cubics) {
    const last = cubics.at(-1)!
    const segs = cubics.map(([c1, c2, p]) => (p === last[2] ? [c1, c2, cut(p, c2, trimEnd)] : [c1, c2, p]))
    return `M${pt(cut(pts[0], cubics[0][0], trimStart))}${segs.map((c) => `C${c.map(pt).join(' ')}`).join('')}`
  }
  const p = [...pts]
  p[0] = cut(pts[0], pts[1], trimStart)
  p[p.length - 1] = cut(pts.at(-1)!, pts.at(-2)!, trimEnd)
  let d = `M${pt(p[0])}`
  for (let i = 1; i < p.length - 1; i++) {
    const r = Math.min(radius, dist(p[i - 1], p[i]) / 2, dist(p[i], p[i + 1]) / 2)
    d += r > 0.5
      ? `L${pt(add(p[i], unit(p[i], p[i - 1]), r))}Q${pt(p[i])} ${pt(add(p[i], unit(p[i], p[i + 1]), r))}`
      : `L${pt(p[i])}`
  }
  return `${d}L${pt(p.at(-1)!)}`
}

/** One end of a line. `dir` points out of the line, at the target. */
export function head(kind: ArrowHead, tip: Point, dir: Point, size: number): { d: string; solid?: boolean; trim: number } {
  /** `back` along the line from the tip, `side` across it. */
  const at = (back: number, side = 0): string => pt([tip[0] - dir[0] * back - dir[1] * side, tip[1] - dir[1] * back + dir[0] * side])
  const half = size * 0.5
  const circle = (from: number, r: number) => `M${at(from)}A${r} ${r} 0 1 0 ${at(from + r * 2)}A${r} ${r} 0 1 0 ${at(from)}Z`
  const bar = (b: number) => `M${at(b, half)}L${at(b, -half)}`
  const crow = `M${at(0, half)}L${at(size)}L${at(0, -half)}`
  switch (kind) {
    case 'none': return { d: '', trim: 0 }
    case 'arrow': return { d: `M${at(size * 0.9, half)}L${at(0)}L${at(size * 0.9, -half)}`, trim: 0 }
    case 'triangle': return { d: `M${at(size, half)}L${at(0)}L${at(size, -half)}Z`, solid: true, trim: size * 0.8 }
    case 'dot': return { d: circle(0, size * 0.35), solid: true, trim: size * 0.35 }
    case 'diamond': return { d: `M${at(0)}L${at(size * 0.7, half * 0.8)}L${at(size * 1.4)}L${at(size * 0.7, -half * 0.8)}Z`, solid: true, trim: size }
    case 'one': return { d: bar(size * 0.7), trim: 0 }
    case 'many': return { d: crow, trim: 0 }
    // The circle is hollow, so the line stops behind it and a short piece continues in front.
    case 'zero-one': return { d: `${bar(size * 0.5)}M${at(0)}L${at(size * 0.8)}${circle(size * 0.8, size * 0.35)}`, trim: size * 1.5 }
    case 'zero-many': return { d: `${crow}M${at(0)}L${at(size)}${circle(size, size * 0.35)}`, trim: size * 1.7 }
  }
}

/** Room that strokes, heads and frame names need outside an element's bounds. */
export const bleed = (e: Element) => (isLine(e) ? headSize(e) : e.type === 'frame' ? 22 : e.style.strokeWidth)
