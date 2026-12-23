/**
 * Lays out all lines of a document together, since where one goes depends on the elements in its way, on the lines
 * next to it and on their labels. The result depends only on the elements, so canvas and export always agree.
 * Searching for a path is the expensive step; it is repeated only for lines that a change can affect.
 */
import type { Box, Element, LineElement, Point } from '../core/types'
import { fit, isLine, outline } from './box'
import { add, boxOf, centerOf, clamp, contains, corners, dist, firstCrossing, grow, inBox, insidePolygon, lerp, overlaps } from './geometry'
import {
  catmullRom, exits, finish, fixedElbow, leaveFrom, ownPoints, pinned, plainPoints, portOf, routeElbow, sCurve, simplify,
  type Exit, type Route,
} from './line'
import { layoutText } from './text'

export type Routes = ReadonlyMap<string, Route>
interface Solid extends Box { id: string; e: Element }
interface Found {
  pts: Point[]
  /** Elements the path was made to avoid, and every path that was tried: together they tell which changes matter. */
  used: Set<string>
  tried: Point[][]
}
interface Memo { e: LineElement; a?: Element; b?: Element; first: Found; key: Point[]; final: Found }

const done = new WeakMap<Element[], Routes>()
let last: { solids: Map<string, Solid>; memos: Map<string, Memo>; routes: Routes } = { solids: new Map(), memos: new Map(), routes: new Map() }

export function layoutLines(elements: Element[]): Routes {
  let routes = done.get(elements)
  if (!routes) done.set(elements, (routes = layout(elements)))
  return routes
}

/** Label of a line, centered on `mid`. */
export const LABEL_WIDTH = 180
export function lineLabel(e: LineElement, mid: Point) {
  const t = layoutText(e.text, e.style, LABEL_WIDTH)
  return { ...t, x: mid[0] - t.w / 2, y: mid[1] - t.h / 2, maxWidth: LABEL_WIDTH, align: 'center' as const, style: e.style }
}
/** How far a head reaches along the line, roughly. */
export const headSize = (e: LineElement) => 7 + e.style.strokeWidth * 2

const aabbs = new WeakMap<Element, Box>()
function aabb(e: Element): Box {
  let b = aabbs.get(e)
  if (!b) aabbs.set(e, (b = boxOf(outline(e))))
  return b
}

function layout(elements: Element[]): Routes {
  const index = new Map(elements.map((e) => [e.id, e])), solids = new Map<string, Solid>()
  const lines: { e: LineElement; a?: Element; b?: Element }[] = []
  for (const e of elements) {
    if (isLine(e)) {
      const [a, b] = [e.start, e.end].map((q) => (q ? index.get(q.elementId) : undefined)).map((q) => (isLine(q) ? undefined : q))
      lines.push({ e, a, b })
    } else if (e.type !== 'frame' && e.type !== 'draw') {
      const before = last.solids.get(e.id)
      solids.set(e.id, before?.e === e ? before : { id: e.id, e, ...aabb(e) })
    }
  }
  const all = [...solids.values()]

  // What changed since last time, to keep every path that this cannot have touched. Seen from a line that was
  // itself moved by `d`, everything that moved along stood still and the rest changed.
  const diffs = new Map<string, { changed: Set<string>; arrived: Box[] }>()
  const diff = (d: Point) => {
    let c = diffs.get(d.join())
    if (c) return c
    diffs.set(d.join(), (c = { changed: new Set(), arrived: [] }))
    for (const s of all) {
      const p = last.solids.get(s.id)
      if (p && same(p.x + d[0], s.x) && same(p.y + d[1], s.y) && same(p.w, s.w) && same(p.h, s.h)) continue
      c.changed.add(s.id)
      c.arrived.push(s)
    }
    for (const id of last.solids.keys()) if (!solids.has(id)) c.changed.add(id)
    return c
  }
  /** `f` moved along by `d`, if nothing in its surroundings could change it. */
  const keep = (f: Found, d: Point): Found | null => {
    const { changed, arrived } = diff(d), next = shift(f, d)
    for (const id of f.used) if (changed.has(id)) return null
    return arrived.some((s) => next.tried.some((t) => passes(t, s, NEAR))) ? null : next
  }

  const memos = new Map<string, Memo>(), paths: { pts: Point[]; cubics: Route['cubics']; elbow: boolean }[] = []
  const auto: { i: number; from: Exit; to: Exit; first: Found | null }[] = []
  const ends: End[] = [], pairs = new Map<string, number[]>()

  lines.forEach(({ e, a, b }, i) => {
    const own = ownPoints(e), bent = own.length > 2
    if (e.routing === 'elbow' && bent) {
      const kept = fixedElbow(own, a, e.start, b, e.end)
      if (kept) return void (paths[i] = { pts: kept, cubics: null, elbow: false })
    }
    if (e.routing === 'straight' || (e.routing === 'curve' && bent)) {
      const pts = plainPoints(e, a, b)
      paths[i] = { pts, cubics: e.routing === 'curve' ? catmullRom(pts) : null, elbow: false }
      if (!bent && a && b && a !== b && [e.start, e.end].every((q) => q!.anchor[0] === 0.5 && q!.anchor[1] === 0.5 && q!.portId === undefined)) {
        const key = a.id < b.id ? `${a.id} ${b.id}` : `${b.id} ${a.id}`
        pairs.set(key, [...(pairs.get(key) ?? []), i])
      }
      return
    }
    const [from, to] = exits(a, e.start, own[0], b, e.end, own.at(-1)!)
    let first: Found | null = null
    if (e.routing === 'elbow') {
      const memo = last.memos.get(e.id), by = memo && movedBy(memo, e, a, b)
      first = (by && keep(memo.first, by)) ?? search(sides(a, e.start, from), sides(b, e.end, to), all, a, b)
      from.dir = leaving(first.pts) ?? from.dir
      to.dir = leaving(first.pts.toReversed()) ?? to.dir
      from.p = first.pts[0]
      to.p = first.pts.at(-1)!
    }
    auto.push({ i, from, to, first })
    const pts = first?.pts ?? [from.p, to.p]
    const pair = [endOf(i, a, e.start, from, pts), endOf(i, b, e.end, to, pts.toReversed())] as const
    for (const q of pair) if (q) ends.push(q)
    if (pair[0] && pair[1]) {
      pair[0].other = pair[1]
      pair[1].other = pair[0]
    }
  })

  spread(ends)
  for (const { i, from, to, first } of auto) {
    const { e, a, b } = lines[i]
    if (!first) {
      paths[i] = { pts: [from.p, to.p], cubics: sCurve(from, to), elbow: false }
      continue
    }
    const key = [from.p, from.dir, to.p, to.dir], old = last.memos.get(e.id), by = old && movedBy(old, e, a, b)
    const level = by && old.key.every((p, n) => dist(n % 2 ? p : add(p, by), key[n]) < 1e-6)
    const final = dist(from.p, first.pts[0]) < 0.01 && dist(to.p, first.pts.at(-1)!) < 0.01 ? first
      : (level && keep(old.final, by)) || search([from], [to], all, a, b, first)
    memos.set(e.id, { e, a, b, first, key, final })
    // Lanes move points, and the memo has to keep the original.
    paths[i] = { pts: final.pts.map((p): Point => [...p]), cubics: null, elbow: true }
  }
  // Straight lines between the same two elements run side by side.
  for (const group of pairs.values()) {
    if (group.length < 2) continue
    const { a, b } = lines[group[0]], [p, q] = a!.id < b!.id ? [a!, b!] : [b!, a!]
    const from = centerOf(aabb(p)), to = centerOf(aabb(q)), d = dist(from, to) || 1
    group.forEach((i, n) => {
      const by = (n - (group.length - 1) / 2) * 14, line = lines[i]
      paths[i].pts = plainPoints(line.e, line.a, line.b, [(-(to[1] - from[1]) / d) * by, ((to[0] - from[0]) / d) * by])
    })
  }
  separate(paths, all)

  const routes = new Map<string, Route>()
  lines.forEach(({ e }, i) => {
    const { pts, cubics } = paths[i], old = last.routes.get(e.id)
    routes.set(e.id, old && samePoints(old.pts, pts) && samePoints(old.cubics?.flat(), cubics?.flat()) ? old : finish(pts, cubics))
  })
  placeLabels(lines, routes, all)
  last = { solids, memos, routes }
  return routes
}

const same = (p: number, q: number) => Math.abs(p - q) < 1e-6
const shift = (f: Found, d: Point): Found =>
  d[0] || d[1] ? { pts: f.pts.map((p) => add(p, d)), used: f.used, tried: f.tried.map((t) => t.map((p) => add(p, d))) } : f

/** How far a line and its ends moved since last time, if moving is all they did. */
function movedBy(m: Memo, e: LineElement, a?: Element, b?: Element): Point | null {
  let d: Point | null = null
  // A line's own position counts only where an end is loose.
  for (const [p, q, counts] of [[m.a, a, true], [m.b, b, true], [m.e, e, !a || !b]] as const) {
    if (p === q && (!p || !counts)) continue
    if (!p || !q) return null
    // Every update copies the style. Paths only depend on it through the size it gives an element, which is compared.
    if (p !== q) for (const k in q) if (!['x', 'y', 'style'].includes(k) && p[k as keyof Element] !== q[k as keyof Element]) return null
    if (p !== q && !isLine(q) && (!same(aabb(p).w, aabb(q).w) || !same(aabb(p).h, aabb(q).h))) return null
    if (!counts) continue
    const by: Point = [q.x - p.x, q.y - p.y]
    if (d && (!same(d[0], by[0]) || !same(d[1], by[1]))) return null
    d ??= by
  }
  return d ?? [0, 0]
}

const samePoints = (p?: Point[], q?: Point[]) =>
  p === q || (!!p && !!q && p.length === q.length && p.every((v, i) => v[0] === q[i][0] && v[1] === q[i][1]))
const leaving = (pts: Point[]): Point | null => {
  const dx = Math.sign(pts[1][0] - pts[0][0]), dy = Math.sign(pts[1][1] - pts[0][1])
  return dx && dy ? null : dx || dy ? [dx, dy] : null
}

// ---- around elements ----

/** Passing closer than this counts as in the way. Less than CLEAR, so a path that keeps its distance is not flagged. */
const NEAR = 8

/** Whether a right-angled path comes within `by` of a box. */
function passes(pts: Point[], o: Box, by: number) {
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]
    if (Math.max(x0, x1) > o.x - by && Math.min(x0, x1) < o.x + o.w + by && Math.max(y0, y1) > o.y - by && Math.min(y0, y1) < o.y + o.h + by) return true
  }
  return false
}

/** The exit that faces the other end first, then the element's other sides for when that way is blocked. */
function sides(el: Element | undefined, bind: LineElement['start'], main: Exit): Exit[] {
  if (!el || !bind || !main.box || pinned(bind)) return [main]
  const dirs: Point[] = portOf(el, bind) ? [[1, 0], [-1, 0]] : [[1, 0], [-1, 0], [0, 1], [0, -1]]
  const others = dirs.filter((d) => d[0] !== main.dir[0] || d[1] !== main.dir[1])
  const f = fit(el), port = portOf(el, bind)
  return [main, ...others.map((dir): Exit => ({
    dir, box: main.box, cost: 20,
    p: port ? [dir[0] > 0 ? main.box!.x + main.box!.w : main.box!.x, main.p[1]]
      : leaveFrom(el, [f.x + bind.anchor[0] * f.w, f.y + bind.anchor[1] * f.h], dir),
  }))]
}

/**
 * Routes with nothing in the way, sees what that runs into, and tries again around it until the path is clear.
 * Only elements that ever got in the way take part, which keeps the search small in a large document. `start` is the
 * path found before its ends were spread out; mostly it only needs its first and last leg moved.
 */
function search(from: Exit[], to: Exit[], all: Solid[], a?: Element, b?: Element, start?: Found): Found {
  const obstacles = start ? all.filter((s) => start.used.has(s.id)) : []
  const pts = (start && slide(start.pts, from[0].p, to[0].p, obstacles)) ?? routeElbow([from[0]], [to[0]], obstacles)
  const found: Found = { pts, used: new Set(start?.used), tried: [pts] }
  const [p, q] = [from[0], to[0]], inA = p.box && centerOf(p.box), inB = q.box && centerOf(q.box)
  // Whatever an end sits in is its surroundings, and what sits on an end's own element is part of it.
  const ignored = (s: Solid) => s.e === a || s.e === b || inBox(p.p, s) || inBox(q.p, s) || (!!inA && inBox(inA, s)) || (!!inB && inBox(inB, s))
    || (!!p.box && contains(p.box, s)) || (!!q.box && contains(q.box, s))
  for (let round = 0; round < 10; round++) {
    const hit = all.filter((s) => !found.used.has(s.id) && passes(found.pts, s, NEAR) && !ignored(s))
    if (!hit.length) break
    for (const s of hit) found.used.add(s.id)
    obstacles.push(...hit)
    found.pts = routeElbow(from, to, obstacles)
    found.tried.push(found.pts)
  }
  // Boxed in: better the plain route than a long detour that still crosses something.
  if (obstacles.some((s) => passes(found.pts, s, -1))) found.pts = routeElbow([from[0]], [to[0]])
  else if (obstacles.length) found.pts = unjog(found.pts, [...obstacles, ...[p.box, q.box].filter((b) => !!b)])
  return found
}

/** Moves the first and last leg sideways to new ends. Null if that would turn a leg around or run into something. */
function slide(pts: Point[], from: Point, to: Point, boxes: Box[]): Point[] | null {
  if (pts.length < 4) return null
  const next = pts.map((p): Point => [...p]), n = pts.length - 1
  for (const [end, corner, p] of [[0, 1, from], [n, n - 1, to]] as const) {
    const k = pts[end][0] === pts[corner][0] ? 0 : 1
    next[end] = [...p]
    next[corner][k] = p[k]
  }
  const turned = next.some((p, i) => i && [0, 1].some((k) => Math.sign(p[k] - next[i - 1][k]) !== Math.sign(pts[i][k] - pts[i - 1][k])))
  return turned || boxes.some((b) => passes(next, b, NEAR)) ? null : next
}

/** Takes out small steps that are only there because one obstacle's clearance ends a little beside another line. */
function unjog(pts: Point[], boxes: Box[]): Point[] {
  for (let i = 1; i < pts.length - 2; i++) {
    const p = pts[i], q = pts[i + 1], k = Math.abs(p[0] - q[0]) > Math.abs(p[1] - q[1]) ? 0 : 1
    if (dist(p, q) >= 20) continue
    // Move the stretch before the step level with the one after it, or the other way round. The ends stay.
    for (const [from, at] of [[i - 1, q[k]], [i + 1, p[k]]]) {
      if (from < 1 || from + 1 > pts.length - 2) continue
      const next = pts.map((v, n): Point => (n === from || n === from + 1 ? (k ? [v[0], at] : [at, v[1]]) : v))
      if (!boxes.some((b) => passes(next.slice(1, -1), b, 6))) return unjog(simplify(next), boxes)
    }
  }
  return pts
}

// ---- spreading ends along a side ----

interface End {
  line: number; el: Element; exit: Exit
  /** Axis the side runs along: 1 for the left and right side. */
  k: 0 | 1
  /** Which way the path turns first, and where it goes, along the side. */
  turn: number; far: number
  /** In the middle of the side, so the exact spot was nobody's choice. */
  movable: boolean
  other?: End; group?: End[]
}

function endOf(line: number, el: Element | undefined, bind: LineElement['start'], exit: Exit, pts: Point[]): End | null {
  if (!el || !bind || !exit.box) return null
  const k = exit.dir[0] ? 1 : 0, [x, y] = bind.anchor, port = portOf(el, bind)
  const mid = (v: number) => Math.abs(v - 0.5) < 0.01
  return {
    line, el, exit, k, movable: !port && (pinned(bind) ? mid(x) || mid(y) : mid(x) && mid(y)),
    turn: pts.length > 2 ? Math.sign(pts[2][k] - pts[1][k]) : 0, far: pts.at(-1)![k],
  }
}

const GAP = 20
function spread(ends: End[]) {
  const bySide = new Map<string, End[]>()
  for (const q of ends) {
    const key = `${q.el.id} ${q.exit.dir[0]} ${q.exit.dir[1]}`
    bySide.set(key, [...(bySide.get(key) ?? []), q])
  }
  const span = ({ exit, k, el }: End) => {
    const lo = k ? exit.box!.y : exit.box!.x, size = k ? exit.box!.h : exit.box!.w
    const margin = Math.min(el.type === 'ellipse' || el.type === 'diamond' ? size : 12, size * 0.3)
    return { lo: lo + margin, hi: lo + size - margin, mid: lo + size / 2 }
  }
  const put = (q: End, at: number) => {
    const inside = centerOf(q.exit.box!)
    inside[q.k] = at
    q.exit.p = leaveFrom(q.el, inside, q.exit.dir)
  }
  for (const group of bySide.values()) {
    const free = group.filter((q) => q.movable)
    for (const q of group) q.group = group
    if (free.length < 2) continue
    // In the order the lines fan out, so they do not cross right after leaving.
    free.sort((p, q) => p.turn - q.turn || p.far - q.far || p.line - q.line)
    const { lo, hi, mid } = span(free[0]), gap = Math.min(GAP, (hi - lo) / (free.length - 1)), width = gap * (free.length - 1)
    // A single straight line keeps the middle and the others go beside it.
    const straight = free.filter((q) => !q.turn && Math.abs(q.far - mid) < 1)
    const start = straight.length === 1 ? mid - free.indexOf(straight[0]) * gap : mid - width / 2
    const from = clamp(start, lo, hi - width)
    free.forEach((q, i) => put(q, from + i * gap))
  }
  // Ends that face each other nearly level: shift the one with room, instead of drawing a tiny step.
  for (const q of ends) {
    const o = q.other
    if (!o || o.line !== q.line || q.k !== o.k || q.exit.dir[0] !== -o.exit.dir[0] || q.exit.dir[1] !== -o.exit.dir[1]) continue
    const at = q.exit.p[q.k], off = Math.abs(at - o.exit.p[o.k])
    if (off < 0.01 || off > 16 || !o.movable) continue
    const { lo, hi } = span(o), was = o.exit.p[o.k]
    // Neighbours on that side keep their order and some distance.
    const free = o.group!.every((n) => n === o || ((n.exit.p[o.k] - at) * (n.exit.p[o.k] - was) > 0 && Math.abs(n.exit.p[o.k] - at) >= 10))
    if (free && at >= lo && at <= hi) put(o, at)
  }
}

// ---- lanes ----

const LANE = 10
interface Seg {
  line: number; i: number; at: number; lo: number; hi: number; fixed: boolean
  /** Where the path goes on from each end of the segment: which side, and at what height. */
  links: { side: number; v: number }[]
}

/** Moves apart segments of different elbows that run on top of each other. */
function separate(paths: { pts: Point[]; elbow: boolean }[], all: Solid[]) {
  for (const k of [0, 1] as const) {
    const o = (1 - k) as 0 | 1, segs: Seg[] = []
    paths.forEach(({ pts, elbow }, line) => {
      if (!elbow) return
      for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1]
        if (Math.abs(p[k] - q[k]) > 0.01 || Math.abs(p[o] - q[o]) < 0.01) continue
        const links = [[pts[i - 1], p], [pts[i + 2], q]].flatMap(([to, at]) => (to ? [{ side: Math.sign(to[k] - p[k]), v: at[o] }] : []))
        segs.push({ line, i, at: p[k], lo: Math.min(p[o], q[o]), hi: Math.max(p[o], q[o]), fixed: i === 0 || i === pts.length - 2, links })
      }
    })
    segs.sort((p, q) => p.at - q.at)
    const seen = new Set<Seg>()
    segs.forEach((seed, n) => {
      if (seen.has(seed)) return
      seen.add(seed)
      const group = [seed]
      for (let g = 0; g < group.length; g++) {
        const p = group[g]
        for (let m = n + 1; m < segs.length && segs[m].at - p.at < LANE - 2; m++) {
          const q = segs[m]
          if (!seen.has(q) && p.at - q.at < LANE - 2 && p.lo < q.hi - 1 && q.lo < p.hi - 1 && !group.some((r) => r.line === q.line)) {
            seen.add(q)
            group.push(q)
          }
        }
      }
      if (group.length > 1 && group.some((q) => !q.fixed)) lane(group, k, paths, all)
    })
  }
}

/** How often p and q cross when p takes the lower lane. */
const crossings = (p: Seg, q: Seg) =>
  p.links.filter((l) => l.side > 0 && l.v > q.lo && l.v < q.hi).length + q.links.filter((l) => l.side < 0 && l.v > p.lo && l.v < p.hi).length

function lane(group: Seg[], k: 0 | 1, paths: { pts: Point[] }[], all: Solid[]) {
  const order: Seg[] = []
  for (const q of group.sort((p, r) => p.line - r.line)) {
    // Insert where it causes the fewest crossings.
    const costs = Array.from({ length: order.length + 1 }, (_, at) =>
      order.reduce((n, r, i) => n + (i < at ? crossings(r, q) : crossings(q, r)), 0))
    order.splice(costs.lastIndexOf(Math.min(...costs)), 0, q)
  }
  const lo = Math.min(...group.map((q) => q.lo)), hi = Math.max(...group.map((q) => q.hi))
  const anchor = order.findIndex((q) => q.fixed), n = order.length - 1
  const at = anchor < 0 ? order.reduce((s, q) => s + q.at, 0) / order.length : order[anchor].at
  // The free channel these lanes run in.
  let left = -Infinity, right = Infinity
  for (const s of all) {
    const [a, b, from, to] = k ? [s.x, s.x + s.w, s.y, s.y + s.h] : [s.y, s.y + s.h, s.x, s.x + s.w]
    if (b <= lo || a >= hi || (from < at && to > at)) continue
    if (to <= at) left = Math.max(left, to + 6)
    if (from >= at) right = Math.min(right, from - 6)
  }
  let gap = LANE, first: number
  if (anchor < 0) {
    gap = clamp((right - left) / n, 0, LANE)
    first = clamp(at - (n * gap) / 2, left, Math.max(left, right - n * gap))
  } else {
    if (anchor) gap = Math.min(gap, Math.max(0, (at - left) / anchor))
    if (anchor < n) gap = Math.min(gap, Math.max(0, (right - at) / (n - anchor)))
    first = at - anchor * gap
  }
  order.forEach((q, i) => {
    if (q.fixed) return
    const { pts } = paths[q.line]
    pts[q.i][k] = pts[q.i + 1][k] = first + i * gap
  })
}

// ---- labels ----

const around = (p: Point, w: number, h: number): Box => ({ x: p[0] - w / 2, y: p[1] - h / 2, w, h })
const touches = (pts: Point[], b: Box) => pts.slice(1).some((q, i) => {
  const p = pts[i]
  return overlaps(boxOf([p, q]), b) && (inBox(p, b) || inBox(q, b) || !!firstCrossing(p, q, corners(b)))
})

/** Puts each label on the longest stretch of its line where it hides no element, arrow head or other label. */
function placeLabels(lines: { e: LineElement }[], routes: Map<string, Route>, all: Solid[]) {
  const labelled = lines.filter(({ e }) => e.text)
  if (!labelled.length) return
  const heads = lines.flatMap(({ e }) => {
    const r = routes.get(e.id)!, size = headSize(e)
    return ([[e.startHead, r.pts[0], r.dirs[0]], [e.endHead, r.pts.at(-1)!, r.dirs[1]]] as const)
      .flatMap(([kind, tip, dir]) => (kind === 'none' ? [] : [grow(boxOf([tip, add(tip, dir, -size * (kind.startsWith('zero') ? 1.7 : 1))]), size / 2)]))
  })
  const taken: Box[] = []
  for (const { e } of labelled) {
    const r = routes.get(e.id)!, t = lineLabel(e, r.mid), w = t.w + 8, h = t.h + 2
    // Only what is near this line can matter.
    const area = grow(r.box, Math.max(w, h) + 8), close = <T extends Box>(b: T) => overlaps(b, area)
    const outer = [r.poly[0], r.poly.at(-1)!]
    const nodes = all.filter((s) => close(s) && !(s.id !== e.start?.elementId && s.id !== e.end?.elementId && outer.some((p) => inBox(p, s) && insidePolygon(p, outline(s.e)))))
    const tips = heads.filter(close), others = lines.filter((o) => o.e !== e && close(routes.get(o.e.id)!.box)).map((o) => routes.get(o.e.id)!.poly)
    const count = (list: Box[], b: Box) => list.reduce((n, o) => n + (overlaps(o, b) ? 1 : 0), 0)
    let best = r.mid, least = Infinity
    const consider = (p: Point, cost: number) => {
      if (cost >= least) return
      const b = around(p, w, h)
      cost += count(nodes, b) * 1000 + count(taken, b) * 800 + count(tips, b) * 600 + others.reduce((n, o) => n + (touches(o, b) ? 70 : 0), 0)
      if (cost < least) {
        least = cost
        best = p
      }
    }
    const spots = [0.5, 0.35, 0.65, 0.2, 0.8]
    if (r.cubics) for (const f of spots) consider(r.poly[Math.round(f * (r.poly.length - 1))], Math.abs(f - 0.5) * 40)
    else {
      const segs = r.pts.slice(1).map((q, i) => ({ p: r.pts[i], q, len: dist(r.pts[i], q) })), longest = Math.max(...segs.map((s) => s.len), 1)
      const off = headSize(e) / 2 + 1
      for (const beside of [false, true]) {
        // Next to the line is only for when there is no room on it.
        if (beside && least < 500) break
        for (const { p, q, len } of segs) {
          const flat = Math.abs(p[0] - q[0]) > Math.abs(p[1] - q[1])
          const base = (1 - len / longest) * 50 + (len < (flat ? w : h) ? 30 : 0) + (beside ? 100 : 0)
          for (const f of spots) for (const side of beside ? [-1, 1] : [0]) {
            const at = lerp(p, q, f)
            consider(flat ? [at[0], at[1] + side * (h / 2 + off)] : [at[0] + side * (w / 2 + off), at[1]], base + Math.abs(f - 0.5) * 40)
          }
        }
      }
    }
    taken.push(around(best, w, h))
    if (best[0] !== r.mid[0] || best[1] !== r.mid[1]) routes.set(e.id, { ...r, mid: best })
  }
}
