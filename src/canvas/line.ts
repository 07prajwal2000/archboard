/** Geometry of a single line: where it attaches, its path, and the elbow router. `route.ts` lays all lines out together. */
import type { Binding, Box, Element, LineElement, Point } from '../core/types'
import { defOf, fit, outline } from './box'
import { add, boxOf, centerOf, clamp, corners, dist, firstCrossing, grow, inBox, lerp, rotate, unit } from './geometry'

export interface Route {
  /** World corner or control points; first and last are the real ends. */
  pts: Point[]
  /** Flattened path, for hit testing and bounds. */
  poly: Point[]
  /** Cubic segments when curved: [control, control, end] after pts[0]. */
  cubics: [Point, Point, Point][] | null
  /** Unit vectors pointing out of the line at its start and end. */
  dirs: [Point, Point]
  /** Where the label is centered. */
  mid: Point
  box: Box
}

/** Points as stored, in world space. */
export function ownPoints(e: LineElement): Point[] {
  const pts = e.points.map((p): Point => [p[0] + e.x, p[1] + e.y])
  while (pts.length < 2) pts.push(pts[0] ?? [e.x, e.y])
  if (!e.angle) return pts
  const c = centerOf(boxOf(pts))
  return pts.map((p) => rotate(p, c, e.angle))
}

/** Path of a line that does not route itself: straight, or curved through its own points. */
export function plainPoints(e: LineElement, a?: Element, b?: Element, shift: Point = [0, 0]): Point[] {
  const own = ownPoints(e), inner = own.slice(1, -1), start = a && e.start, end = b && e.end
  const from = start ? add(anchorPoint(a, start), shift) : own[0], to = end ? add(anchorPoint(b, end), shift) : own.at(-1)!
  return [
    start ? clip(a, start, inner[0] ?? to, from) : from, ...inner,
    end ? clip(b, end, inner.at(-1) ?? from, to) : to,
  ]
}

/** An S-curve that leaves both ends the way an elbow would. */
export const sCurve = (from: Exit, to: Exit): Route['cubics'] => {
  const k = clamp(dist(from.p, to.p) / 2, 0, 160)
  return [[add(from.p, from.dir, k), add(to.p, to.dir, k), to.p]]
}

export function finish(pts: Point[], cubics: Route['cubics']): Route {
  let poly = pts
  if (cubics) {
    poly = [pts[0]]
    for (const [c1, c2, p] of cubics) {
      const from = poly.at(-1)!
      for (let i = 1; i <= 20; i++) {
        const u = i / 20, v = 1 - u
        poly.push([0, 1].map((k) => v ** 3 * from[k] + 3 * v * v * u * c1[k] + 3 * v * u * u * c2[k] + u ** 3 * p[k]) as Point)
      }
    }
  }
  // Coincident points have no direction, so look for the nearest distinct one.
  const next = (list: Point[]) => list.find((p) => dist(p, list[0]) > 0.01) ?? add(list[0], [-1, 0])
  return {
    pts, poly, cubics, box: boxOf(poly), mid: midpoint(poly),
    dirs: [unit(next(poly), poly[0]), unit(next(poly.toReversed()), poly.at(-1)!)],
  }
}

/** Halfway along the path. */
function midpoint(poly: Point[]): Point {
  let left = poly.reduce((n, p, i) => n + (i ? dist(p, poly[i - 1]) : 0), 0) / 2
  for (let i = 1; i < poly.length; i++) {
    const d = dist(poly[i - 1], poly[i])
    if (left <= d) return lerp(poly[i - 1], poly[i], d ? left / d : 0)
    left -= d
  }
  return poly.at(-1)!
}

export function catmullRom(p: Point[]): [Point, Point, Point][] {
  return p.slice(1).map((to, i) => {
    const from = p[i], before = p[i - 1] ?? from, after = p[i + 2] ?? to
    return [add(from, [to[0] - before[0], to[1] - before[1]], 1 / 6), add(to, [after[0] - from[0], after[1] - from[1]], -1 / 6), to]
  })
}

// ---- attaching ----

export const portsOf = (e: Element) => defOf(e)?.ports?.(fit(e)) ?? []
export const portOf = (e: Element, b: Binding) => (b.portId === undefined ? undefined : portsOf(e).find((p) => p.id === b.portId))

export function toWorld(raw: Element, x: number, y: number): Point {
  const e = fit(raw)
  return rotate([e.x + x, e.y + y], centerOf(e), e.angle)
}
function anchorPoint(raw: Element, b: Binding): Point {
  const e = fit(raw), port = portOf(e, b)
  return port ? toWorld(e, e.w / 2, port.y) : toWorld(e, b.anchor[0] * e.w, b.anchor[1] * e.h)
}

/** Where a line coming from `from` meets the outline on its way to the anchor. */
function clip(raw: Element, b: Binding, from: Point, anchor: Point): Point {
  const e = fit(raw), port = portOf(e, b)
  if (port) {
    const [x] = rotate(from, centerOf(e), -e.angle)
    return toWorld(e, x < e.x + e.w / 2 ? 0 : e.w, port.y)
  }
  return firstCrossing(from, anchor, outline(raw)) ?? anchor
}

/** One end of a routed line: the point, the direction out of the element, and the element's box if there is one. */
export interface Exit { p: Point; dir: Point; box: Box | null; cost?: number }

/** Axis direction from one box to another, along whichever axis has more room between them. */
export function facing(from: Box, to: Box): Point {
  const gapX = Math.max(to.x - from.x - from.w, from.x - to.x - to.w)
  const gapY = Math.max(to.y - from.y - from.h, from.y - to.y - to.h)
  const [fx, fy] = centerOf(from), [tx, ty] = centerOf(to)
  return gapX >= gapY ? [tx >= fx ? 1 : -1, 0] : [0, ty >= fy ? 1 : -1]
}

export function leave(raw: Element, b: Binding, dir: Point): Point {
  const e = fit(raw), port = portOf(e, b)
  if (port) return toWorld(e, rotate(dir, [0, 0], -e.angle)[0] < 0 ? 0 : e.w, port.y)
  const anchor = anchorPoint(e, b)
  return leaveFrom(raw, anchor, dir)
}
/** Where a ray from inside the element crosses its outline. */
export const leaveFrom = (raw: Element, inside: Point, dir: Point) => firstCrossing(add(inside, dir, 1e5), inside, outline(raw)) ?? inside

/** The element's side an anchor is pinned to, if it is on an edge. */
export const pinned = ({ anchor: [x, y] }: Binding): Point | null => (x <= 0 ? [-1, 0] : x >= 1 ? [1, 0] : y <= 0 ? [0, -1] : y >= 1 ? [0, 1] : null)

function exitOf(raw: Element | undefined, b: Binding | null | undefined, free: Point, other: Box): Exit {
  if (!raw || !b) return { p: free, dir: facing({ x: free[0], y: free[1], w: 0, h: 0 }, other), box: null }
  const box = boxOf(corners(fit(raw), raw.angle))
  let dir: Point
  if (portOf(raw, b)) dir = other.x + other.w <= box.x ? [-1, 0] : [1, 0]
  else {
    // An anchor on an edge pins that side; an inner anchor lets the route choose.
    const side = pinned(b)
    dir = side ? axis(rotate(side, [0, 0], raw.angle)) : facing(box, other)
  }
  return { p: leave(raw, b, dir), dir, box }
}
const axis = ([x, y]: Point): Point => (Math.abs(x) >= Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)])

export function exits(a: Element | undefined, start: Binding | null | undefined, s: Point, b: Element | undefined, end: Binding | null | undefined, t: Point): [Exit, Exit] {
  const at = (p: Point): Box => ({ x: p[0], y: p[1], w: 0, h: 0 })
  const boxA = a && start ? boxOf(corners(fit(a), a.angle)) : at(s), boxB = b && end ? boxOf(corners(fit(b), b.angle)) : at(t)
  const from = exitOf(a, start, s, boxB), to = exitOf(b, end, t, boxA)
  // A loop on one element would otherwise leave and enter at the same point.
  if (a && a === b && start && end && dist(from.p, to.p) < 1) {
    to.dir = from.dir[0] ? [0, 1] : [1, 0]
    to.p = leave(b, end, to.dir)
  }
  return [from, to]
}

// ---- elbow routing ----

const STUB = 20

/** Room an elbow keeps from elements it passes. */
export const CLEAR = 12
/** Cost of a corner, in pixels of extra length someone would rather walk. */
const BEND = 60

/**
 * Best right-angled path from one of `from` to one of `to`: short, few corners, around both ends' boxes and the
 * obstacles. It always returns a path; when everything is blocked that path crosses something.
 */
export function routeElbow(from: Exit[], to: Exit[], obstacles: Box[] = []): Point[] {
  const A = from[0].box, B = to[0].box
  let pad = STUB
  if (A && B) {
    const gap = Math.max(B.x - A.x - A.w, A.x - B.x - B.w, B.y - A.y - A.h, A.y - B.y - B.h)
    if (gap > 0) pad = Math.min(STUB, gap / 2)
  }
  // Stubs start at the box edge, which is not the outline on ellipses and diamonds. In a narrow gap they turn halfway.
  const stub = ({ p, dir, box }: Exit): Point => {
    if (!box) return p
    const k = dir[0] ? 0 : 1, sign = dir[k], edge = k ? (sign > 0 ? box.y + box.h : box.y) : sign > 0 ? box.x + box.w : box.x
    let reach = pad
    for (const o of obstacles) {
      const [lo, hi, near] = k ? [o.x, o.x + o.w, sign > 0 ? o.y : o.y + o.h] : [o.y, o.y + o.h, sign > 0 ? o.x : o.x + o.w]
      const gap = (near - edge) * sign
      if (gap > 0 && p[1 - k] > lo - CLEAR && p[1 - k] < hi + CLEAR) reach = Math.min(reach, Math.max(6, gap / 2))
    }
    return k ? [p[0], edge + sign * reach] : [edge + sign * reach, p[1]]
  }
  const S = from.map(stub), T = to.map(stub)
  const ends = [A, B].filter((x): x is Box => !!x), around = ends.map((x) => grow(x, pad)), wide = obstacles.map((o) => grow(o, CLEAR))

  // Lines worth turning on: stubs, box edges with clearance, and the middle of every gap, which is preferred.
  const middle = (k: 0 | 1) => {
    const lo = k ? 'y' : 'x', size = k ? 'h' : 'w', out = new Set<number>()
    const between = (p: Box, q: Box) => {
      if (q[lo] > p[lo] + p[size]) out.add((p[lo] + p[size] + q[lo]) / 2)
      else if (p[lo] > q[lo] + q[size]) out.add((q[lo] + q[size] + p[lo]) / 2)
    }
    if (A && B) between(A, B)
    if (!out.size) out.add((S[0][k] + T[0][k]) / 2)
    for (const o of obstacles) for (const e of ends) between(e, o)
    return out
  }
  const mx = middle(0), my = middle(1)
  const lines = (k: 0 | 1, mids: Set<number>) => {
    const lo = k ? 'y' : 'x', size = k ? 'h' : 'w'
    return [...new Set([...S.map((p) => p[k]), ...T.map((p) => p[k]), ...mids, ...[...around, ...wide].flatMap((o) => [o[lo], o[lo] + o[size]])])].sort((p, q) => p - q)
  }
  const xs = lines(0, mx), ys = lines(1, my), W = xs.length, H = ys.length

  const DIRS: Point[] = [[1, 0], [0, 1], [-1, 0], [0, -1]]
  const heading = (x: number, y: number) => DIRS.findIndex((q) => q[0] === x && q[1] === y)
  const id = (x: number, y: number, d: number) => (y * W + x) * 4 + d
  const cost = new Float64Array(W * H * 4).fill(Infinity), prev = new Int32Array(W * H * 4).fill(-1), closed = new Uint8Array(W * H * 4)
  const goals = new Map(to.map((t, i) => [id(xs.indexOf(T[i][0]), ys.indexOf(T[i][1]), heading(-t.dir[0], -t.dir[1])), i]))
  const inside = (m: Point, o: Box, by = 0) => m[0] > o.x + by && m[0] < o.x + o.w - by && m[1] > o.y + by && m[1] < o.y + o.h - by
  /** Extra cost of a piece between two neighbouring crossings: closeness is allowed, passing through is a last resort. */
  const known = new Float64Array(W * H * 2).fill(-1)
  const penalty = (piece: number, p: Point, q: Point, len: number) => {
    if (known[piece] >= 0) return known[piece]
    const m = lerp(p, q, 0.5)
    let n = 0
    for (let i = 0; i < ends.length; i++) n += inside(m, ends[i]) ? 5000 : inside(m, around[i], 0.01) ? 400 : 0
    for (let i = 0; i < wide.length; i++) if (inside(m, wide[i], 0.01)) n += inside(m, obstacles[i]) ? 5000 : len * 4
    return (known[piece] = n)
  }

  // A* over grid crossings x heading, with a binary heap of [cost + distance still to go at least, state].
  const heap: [number, number][] = []
  const ahead = (s: number) => {
    const cell = s >> 2, x = xs[cell % W], y = ys[Math.floor(cell / W)]
    let n = Infinity
    for (const t of T) n = Math.min(n, Math.abs(t[0] - x) + Math.abs(t[1] - y))
    return n
  }
  const push = (c: number, s: number, before: number) => {
    if (c >= cost[s]) return
    cost[s] = c
    prev[s] = before
    let i = heap.push([c + ahead(s), s]) - 1
    while (i) {
      const up = (i - 1) >> 1
      if (heap[up][0] <= heap[i][0]) break
      ;[heap[up], heap[i]] = [heap[i], heap[up]]
      i = up
    }
  }
  const pop = () => {
    const top = heap[0], end = heap.pop()!
    if (heap.length) {
      heap[0] = end
      for (let i = 0; ;) {
        let c = 2 * i + 1
        if (c >= heap.length) break
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++
        if (heap[i][0] <= heap[c][0]) break
        ;[heap[c], heap[i]] = [heap[i], heap[c]]
        i = c
      }
    }
    return top
  }
  from.forEach((f, i) => push(f.cost ?? 0, id(xs.indexOf(S[i][0]), ys.indexOf(S[i][1]), heading(f.dir[0], f.dir[1])), -1))
  let best = Infinity, last = -1
  while (heap.length) {
    const [least, u] = pop(), c = cost[u]
    if (least >= best) break
    if (closed[u]) continue
    closed[u] = 1
    const goal = goals.get(u)
    if (goal !== undefined && c + (to[goal].cost ?? 0) < best) {
      best = c + (to[goal].cost ?? 0)
      last = u
    }
    const d = u % 4, x = ((u - d) / 4) % W, y = Math.floor((u - d) / 4 / W)
    // Turning in the middle of a gap is a touch cheaper: of equal routes the symmetric one wins.
    const bend = c + BEND - (mx.has(xs[x]) || my.has(ys[y]) ? 1 : 0)
    push(bend, id(x, y, (d + 1) % 4), u)
    push(bend, id(x, y, (d + 3) % 4), u)
    const nx = x + DIRS[d][0], ny = y + DIRS[d][1]
    if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue
    const p: Point = [xs[x], ys[y]], q: Point = [xs[nx], ys[ny]], len = dist(p, q)
    push(c + len + penalty((Math.min(y, ny) * W + Math.min(x, nx)) * 2 + (d & 1), p, q, len), id(nx, ny, d), u)
  }
  const path: Point[] = []
  let first = last
  for (let u = last; u >= 0; u = prev[u]) {
    const cell = Math.floor(u / 4)
    path.unshift([xs[cell % W], ys[Math.floor(cell / W)]])
    first = u
  }
  // The two stubs that were chosen tell which ends were.
  const begun = from.findIndex((f, i) => id(xs.indexOf(S[i][0]), ys.indexOf(S[i][1]), heading(f.dir[0], f.dir[1])) === first)
  return simplify([from[Math.max(0, begun)].p, ...path, to[goals.get(last) ?? 0].p])
}

/** An elbow the user has bent: inner corners stay, the first and last follow their ends. Null when that no longer works. */
export function fixedElbow(own: Point[], a: Element | undefined, start: Binding | null | undefined, b: Element | undefined, end: Binding | null | undefined): Point[] | null {
  const inner = own.slice(1, -1).map((p): Point => [...p]), n = inner.length
  const wide = (p: Point, q: Point) => Math.abs(p[0] - q[0]) >= Math.abs(p[1] - q[1])
  // The first leg is perpendicular to the one after it; with a single corner only the leg itself tells.
  const firstWide = n > 1 ? !wide(inner[0], inner[1]) : wide(own[0], inner[0])
  const lastWide = n > 1 ? !wide(inner[n - 2], inner[n - 1]) : !firstWide
  const tip = (el: Element | undefined, bind: Binding | null | undefined, free: Point, corner: Point, w: boolean): Point | null => {
    if (!el || !bind) return free
    const box = boxOf(corners(fit(el), el.angle)), c = centerOf(box)
    if (inBox(corner, box)) return null
    return leave(el, bind, w ? [corner[0] >= c[0] ? 1 : -1, 0] : [0, corner[1] >= c[1] ? 1 : -1])
  }
  const s = tip(a, start, own[0], inner[0], firstWide), t = tip(b, end, own.at(-1)!, inner[n - 1], lastWide)
  if (!s || !t) return null
  inner[0][firstWide ? 1 : 0] = s[firstWide ? 1 : 0]
  inner[n - 1][lastWide ? 1 : 0] = t[lastWide ? 1 : 0]
  const out: Point[] = [s]
  for (const p of [...inner, t]) {
    const q = out.at(-1)!
    if (Math.abs(p[0] - q[0]) > 0.01 && Math.abs(p[1] - q[1]) > 0.01) out.push([p[0], q[1]])
    out.push(p)
  }
  return simplify(out)
}

/** Drops repeated points and points in the middle of a straight run. */
export function simplify(pts: Point[]): Point[] {
  const out: Point[] = []
  for (const p of pts) {
    if (out.length && dist(out.at(-1)!, p) < 0.01) continue
    const a = out.at(-2), b = out.at(-1)
    if (a && b && Math.abs((b[0] - a[0]) * (p[1] - b[1]) - (b[1] - a[1]) * (p[0] - b[0])) < 0.01) out.pop()
    out.push(p)
  }
  return out.length > 1 ? out : [pts[0], pts.at(-1)!]
}

/** Slides segment `i` of an elbow sideways to pass through `to`. End segments split, so the ends stay put. */
export function moveSegment(pts: Point[], i: number, to: Point): Point[] {
  const a = pts[i], b = pts[i + 1], k = Math.abs(a[1] - b[1]) < 0.01 ? 1 : 0
  const slide = (p: Point): Point => (k ? [p[0], to[1]] : [to[0], p[1]])
  const reach = Math.min(STUB, dist(a, b) / 3)
  const stubA = add(a, unit(a, b), reach), stubB = add(b, unit(b, a), reach)
  return simplify([
    ...pts.slice(0, i),
    ...(i === 0 ? [a, stubA, slide(stubA)] : [slide(a)]),
    ...(i === pts.length - 2 ? [slide(stubB), stubB, b] : [slide(b)]),
    ...pts.slice(i + 2),
  ])
}

/** Element fields for a line through these world points. */
export function linePatch(world: Point[]) {
  const b = boxOf(world)
  return { ...b, angle: 0, points: world.map((p): Point => [p[0] - b.x, p[1] - b.y]) }
}
