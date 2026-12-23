/** Plain math. Nothing here knows about elements, the store or the DOM. */
import type { Box, Point } from '../core/types'

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const add = (a: Point, b: Point, k = 1): Point => [a[0] + b[0] * k, a[1] + b[1] * k]
export const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
export const unit = (from: Point, to: Point): Point => {
  const d = dist(from, to)
  return d ? [(to[0] - from[0]) / d, (to[1] - from[1]) / d] : [1, 0]
}
export const centerOf = (b: Box): Point => [b.x + b.w / 2, b.y + b.h / 2]
export function rotate(p: Point, c: Point, a: number): Point {
  if (!a) return p
  const cos = Math.cos(a), sin = Math.sin(a), x = p[0] - c[0], y = p[1] - c[1]
  return [c[0] + x * cos - y * sin, c[1] + x * sin + y * cos]
}
export const corners = (b: Box, angle = 0): Point[] =>
  ([[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]] as Point[]).map((p) => rotate(p, centerOf(b), angle))

export function boxOf(pts: Point[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of pts) {
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  return pts.length ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 }
}
export const union = (boxes: Box[]) => boxOf(boxes.flatMap((b): Point[] => [[b.x, b.y], [b.x + b.w, b.y + b.h]]))
export const grow = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + by * 2, h: b.h + by * 2 })
export const inBox = (p: Point, b: Box) => p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h
export const contains = (o: Box, i: Box) => i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h
export const overlaps = (a: Box, b: Box) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h

export function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy
  return dist(p, lerp(a, b, len ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len, 0, 1) : 0))
}
export function pathDistance(p: Point, pts: Point[], closed = false) {
  let best = pts.length === 1 ? dist(p, pts[0]) : Infinity
  for (let i = 1; i < pts.length; i++) best = Math.min(best, segmentDistance(p, pts[i - 1], pts[i]))
  return closed && pts.length > 2 ? Math.min(best, segmentDistance(p, pts.at(-1)!, pts[0])) : best
}
export function insidePolygon([x, y]: Point, poly: Point[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
/** Where the segment from -> to first crosses the polygon. */
export function firstCrossing(from: Point, to: Point, poly: Point[]): Point | null {
  let best = Infinity
  const rx = to[0] - from[0], ry = to[1] - from[1]
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    const sx = b[0] - a[0], sy = b[1] - a[1], den = rx * sy - ry * sx
    if (Math.abs(den) < 1e-9) continue
    const t = ((a[0] - from[0]) * sy - (a[1] - from[1]) * sx) / den
    const u = ((a[0] - from[0]) * ry - (a[1] - from[1]) * rx) / den
    if (t >= 0 && t <= 1 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t
  }
  return best === Infinity ? null : lerp(from, to, best)
}

export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
export const handleDir = (h: Handle): Point =>
  [h.includes('e') ? 1 : h.includes('w') ? -1 : 0, h.includes('s') ? 1 : h.includes('n') ? -1 : 0]

/**
 * Drags one handle of a rotated box by a world delta. The opposite handle stays put on screen, or the center
 * does with `fromCenter`.
 */
export function resizeBox(
  box: Box, angle: number, handle: Handle, delta: Point,
  opts: { ratio?: boolean; fromCenter?: boolean; min?: { w: number; h: number } } = {},
): Box {
  const [hx, hy] = handleDir(handle), k = opts.fromCenter ? 2 : 1
  const [dx, dy] = rotate(delta, [0, 0], -angle)
  const min = { w: Math.max(1, opts.min?.w ?? 1), h: Math.max(1, opts.min?.h ?? 1) }
  let w = box.w + hx * dx * k, h = box.h + hy * dy * k
  if (opts.ratio && box.w && box.h) {
    const s = Math.max(
      hx && hy ? Math.max(w / box.w, h / box.h) : hx ? w / box.w : h / box.h,
      min.w / box.w, min.h / box.h)
    w = box.w * s
    h = box.h * s
  } else {
    if (hx) w = Math.max(min.w, w)
    if (hy) h = Math.max(min.h, h)
  }
  const c = centerOf(box)
  // The center moves by half the growth, along the box's own axes.
  const shift: Point = opts.fromCenter ? [0, 0] : [(hx * (w - box.w)) / 2, (hy * (h - box.h)) / 2]
  const [cx, cy] = rotate(add(c, shift), c, angle)
  return { x: cx - w / 2, y: cy - h / 2, w, h }
}

export interface Guide { axis: 'x' | 'y'; at: number; from: number; to: number }
/**
 * Offset that lines `xs`/`ys` (candidate edges of what is being dragged) up with other boxes, falling back to
 * the grid on each axis separately.
 */
export function snapOffset(xs: number[], ys: number[], self: Box, others: Box[], reach: number, grid: number) {
  const guides: Guide[] = []
  const axis = (vals: number[], name: 'x' | 'y') => {
    if (!vals.length) return 0
    const size = name === 'x' ? 'w' : 'h', cross = name === 'x' ? 'y' : 'x', crossSize = name === 'x' ? 'h' : 'w'
    let best = reach, offset: number | null = null, hit: { at: number; box: Box } | null = null
    for (const o of others)
      for (const t of [o[name], o[name] + o[size] / 2, o[name] + o[size]])
        for (const v of vals)
          if (Math.abs(t - v) < best) {
            best = Math.abs(t - v)
            offset = t - v
            hit = { at: t, box: o }
          }
    if (hit) {
      const { at, box } = hit
      guides.push({
        axis: name, at,
        from: Math.min(self[cross], box[cross]), to: Math.max(self[cross] + self[crossSize], box[cross] + box[crossSize]),
      })
    }
    return offset ?? Math.round(vals[0] / grid) * grid - vals[0]
  }
  return { dx: axis(xs, 'x'), dy: axis(ys, 'y'), guides }
}

/** Nearest point to `p` that sits at a multiple of 15 degrees from `from`. */
export function constrainAngle(from: Point, p: Point): Point {
  const step = Math.PI / 12, a = Math.round(Math.atan2(p[1] - from[1], p[0] - from[0]) / step) * step
  const dir: Point = [Math.cos(a), Math.sin(a)]
  return add(from, dir, (p[0] - from[0]) * dir[0] + (p[1] - from[1]) * dir[1])
}
