/** Questions about the document: bounds, what is under a point, what belongs together. */
import { byId, deleteElements, updateElements, type ElementPatch } from '../core/commands'
import { beginGesture, commitGesture, useStore } from '../core/store'
import type { Binding, Box, Element, LineElement, Point } from '../core/types'
import { defOf, drawPoints, fit, isLine, labelOf, outline } from './box'
import { boxOf, centerOf, contains, dist, grow, inBox, insidePolygon, pathDistance, rotate, union } from './geometry'
import { finish, linePatch, plainPoints, portsOf, toWorld, type Route } from './line'
import { layoutLines, lineLabel, type Routes } from './route'

type Index = Map<string, Element>
const indexes = new WeakMap<Element[], Index>()
export function indexOf(elements = useStore.getState().doc.elements): Index {
  let m = indexes.get(elements)
  if (!m) indexes.set(elements, (m = new Map(elements.map((e) => [e.id, e]))))
  return m
}

const current = () => layoutLines(useStore.getState().doc.elements)
/** Where a line runs in the open document. */
export const routeOf = (e: LineElement, routes: Routes = current()): Route => routes.get(e.id) ?? finish(plainPoints(e), null)

const boxes = new WeakMap<Element, Box>()
export function boundsOne(e: Element, routes?: Routes): Box {
  if (isLine(e)) {
    const r = routeOf(e, routes)
    return e.text ? union([r.box, lineLabel(e, r.mid)]) : r.box
  }
  let b = boxes.get(e)
  if (!b) {
    b = e.type === 'draw' && !e.angle ? boxOf(drawPoints(e)) : boxOf(outline(e))
    boxes.set(e, b)
  }
  return b
}

/** World bounds including rotation and resolved arrow geometry. */
export function boundsOf(els: Element[]): Box {
  const store = indexOf()
  if (els.every((e) => store.get(e.id) === e)) return union(els.map((e) => boundsOne(e)))
  const routes = layoutLines(within(els))
  return union(els.map((e) => boundsOne(e, routes)))
}
/** The open document with these elements put in. They may be newer than the store, or not in it at all. */
export function within(els: Element[]): Element[] {
  const all = useStore.getState().doc.elements, mine = new Map(els.map((e) => [e.id, e]))
  if (els.every((e) => indexOf().get(e.id) === e)) return all
  return [...all.map((e) => mine.get(e.id) ?? e), ...els.filter((e) => !indexOf().has(e.id))]
}

/** `interior` also counts the inside of unfilled shapes. */
export function hits(e: Element, p: Point, tol: number, interior = false): boolean {
  const reach = tol + e.style.strokeWidth / 2
  if (isLine(e)) {
    const r = routeOf(e)
    return (inBox(p, grow(r.box, reach)) && pathDistance(p, r.poly) <= reach) || (!!e.text && inBox(p, lineLabel(e, r.mid)))
  }
  const local = rotate(p, centerOf(fit(e)), -e.angle)
  if (e.type === 'frame') {
    const l = labelOf(e)!
    if (inBox(local, { ...l, w: l.maxWidth })) return true
  }
  if (!inBox(p, grow(boundsOne(e), reach))) return false
  if (e.type === 'draw') return pathDistance(local, drawPoints(e)) <= reach + e.style.strokeWidth
  const edge = pathDistance(p, outline(e), true) <= reach
  if (edge) return true
  if (e.type === 'frame') return e.style.fill !== 'none' && insidePolygon(p, outline(e))
  if (e.type === 'rect' || e.type === 'ellipse' || e.type === 'diamond') {
    if (e.style.fill !== 'none' || interior) return insidePolygon(p, outline(e))
    const l = e.text ? labelOf(e) : null
    return !!l && inBox(local, { x: l.x, y: l.y, w: l.maxWidth, h: l.h })
  }
  return insidePolygon(p, outline(e))
}

export function topHit(p: Point, tol: number, opts: { interior?: boolean; locked?: boolean } = {}): Element | undefined {
  return useStore.getState().doc.elements.findLast((e) => (opts.locked || !e.locked) && hits(e, p, tol, opts.interior))
}

// ---- groups and frames ----

/** Everything that is selected along with `e`, given the group that has been entered. */
export function unitOf(e: Element, entered: string | null): string[] {
  const at = entered ? e.groupIds.indexOf(entered) : -1
  const group = at < 0 ? e.groupIds.at(-1) : e.groupIds[at - 1]
  if (!group) return [e.id]
  return useStore.getState().doc.elements.filter((o) => o.groupIds.includes(group) && !o.locked).map((o) => o.id)
}

/** Selected elements bundled by the group they are selected as, for align and distribute. */
export function unitsOf(ids: string[], entered: string | null): Element[][] {
  const units = new Map<string, Element[]>()
  for (const id of ids) {
    const e = byId(id)
    if (!e) continue
    const at = entered ? e.groupIds.indexOf(entered) : -1
    const key = (at < 0 ? e.groupIds.at(-1) : e.groupIds[at - 1]) ?? e.id
    units.set(key, [...(units.get(key) ?? []), e])
  }
  return [...units.values()]
}

/** Adds the contents of frames, however deeply nested. In document order. */
export function withChildren(ids: string[]): Element[] {
  const all = useStore.getState().doc.elements, set = new Set(ids)
  for (let size = -1; size !== set.size; ) {
    size = set.size
    for (const e of all) if (e.frameId && set.has(e.frameId)) set.add(e.id)
  }
  return all.filter((e) => set.has(e.id))
}

/** What a move carries: frame contents, and lines that run between moved elements so their bends come along. */
export function moving(ids: string[]): Element[] {
  const els = withChildren(ids), set = new Set(els.map((e) => e.id))
  return useStore.getState().doc.elements.filter((e) => set.has(e.id)
    || (isLine(e) && e.start && e.end && set.has(e.start.elementId) && set.has(e.end.elementId)))
}

export function translate(els: Element[], dx: number, dy: number) {
  updateElements(Object.fromEntries(els.map((e) => [e.id, { x: e.x + dx, y: e.y + dy }])))
}

/** Innermost frame around a point. A frame only fits in a larger one, which also rules out cycles. */
export function frameAt(p: Point, child?: Element): Element | undefined {
  const area = (e: Box) => e.w * e.h
  return useStore.getState().doc.elements
    .filter((f) => f.type === 'frame' && f !== child && !f.locked && insidePolygon(p, outline(f)) && !(child?.type === 'frame' && area(f) <= area(child)))
    .sort((a, b) => area(a) - area(b))[0]
}

/** Reassigns frames after elements were dropped or created. Contents of a frame in the set stay with it. */
export function adopt(ids: string[]) {
  const set = new Set(ids), patches: Record<string, ElementPatch> = {}
  for (const id of ids) {
    const e = byId(id)
    if (!e || (e.frameId && set.has(e.frameId))) continue
    const frameId = frameAt(centerOf(boundsOne(e)), e)?.id ?? null
    if (frameId !== e.frameId) patches[id] = { frameId }
  }
  if (Object.keys(patches).length) updateElements(patches)
}

// ---- lines ----

/** Copies with resolved geometry stored, so they keep their place when a binding is lost. */
export const bake = (els: Element[]) =>
  els.map((e) => {
    if (!isLine(e) || (!e.start && !e.end)) return e
    const { pts } = routeOf(e)
    // An automatic elbow stays automatic.
    return { ...e, ...linePatch(e.routing === 'elbow' && e.points.length <= 2 ? [pts[0], pts.at(-1)!] : pts) }
  })

/** Deletes elements; arrows that were attached to them stay where they were drawn. */
export function removeElements(ids: string[]) {
  const gone = new Set(ids)
  const loose = useStore.getState().doc.elements.filter((e): e is LineElement =>
    isLine(e) && !gone.has(e.id) && ((!!e.start && gone.has(e.start.elementId)) || (!!e.end && gone.has(e.end.elementId))))
  // Keep a gesture that is already open open.
  const nested = !!useStore.getState().gesture
  if (!nested) beginGesture()
  if (loose.length) updateElements(Object.fromEntries(bake(loose).map((e) => [e.id, { x: e.x, y: e.y, w: e.w, h: e.h, angle: e.angle, points: (e as LineElement).points }])))
  deleteElements(ids)
  if (!nested) commitGesture()
}

export interface BindHit { binding: Binding; id: string; at: Point }
/** What an arrow end dropped at `p` would attach to. `other` is the arrow's far end. */
export function bindAt(p: Point, zoom: number, other?: Point): BindHit | null {
  const reach = 12 / zoom
  const all = useStore.getState().doc.elements
  for (let i = all.length - 1; i >= 0; i--) {
    const raw = all[i]
    if (isLine(raw) || raw.type === 'draw' || raw.locked || !inBox(p, grow(boundsOne(raw), reach))) continue
    const poly = outline(raw), nearEdge = pathDistance(p, poly, true) <= reach
    if (!nearEdge) {
      if (!insidePolygon(p, poly) || raw.type === 'frame') continue
      // Drawing inside a container should not attach to the container.
      const hollow = (raw.type === 'rect' || raw.type === 'ellipse' || raw.type === 'diamond') && raw.style.fill === 'none'
      if (hollow && other && insidePolygon(other, poly)) continue
    }
    const e = fit(raw), [lx, ly] = rotate(p, centerOf(e), -e.angle)
    const x = Math.min(e.w, Math.max(0, lx - e.x)), y = Math.min(e.h, Math.max(0, ly - e.y))
    const near = portsOf(e).map((q) => ({ ...q, off: Math.abs(q.y - y) })).sort((a, b) => a.off - b.off)[0]
    if (near && near.off <= 14) {
      const right = x > e.w / 2
      return { id: e.id, at: toWorld(e, right ? e.w : 0, near.y), binding: { elementId: e.id, anchor: [right ? 1 : 0, near.y / e.h], portId: near.id } }
    }
    // Pull to the center and to the middle of each side; otherwise take the exact spot.
    let anchor: Point = [e.w ? x / e.w : 0.5, e.h ? y / e.h : 0.5]
    const magnets: Point[] = [[0.5, 0.5], [0, 0.5], [1, 0.5], [0.5, 0], [0.5, 1]]
    const magnet = magnets.find(([mx, my], n) => dist([x, y], [mx * e.w, my * e.h]) <= (n ? reach : Math.max(reach, Math.min(e.w, e.h) / 4)))
    if (magnet) anchor = magnet
    else {
      // Close to an edge means on the edge, which also pins the side an elbow leaves from.
      const edge = 6 / zoom
      if (x < edge) anchor[0] = 0
      else if (x > e.w - edge) anchor[0] = 1
      else if (y < edge) anchor[1] = 0
      else if (y > e.h - edge) anchor[1] = 1
    }
    return { id: e.id, at: toWorld(e, anchor[0] * e.w, anchor[1] * e.h), binding: { elementId: e.id, anchor } }
  }
  return null
}

export const canEdit = (e: Element) => !e.locked && (!!defOf(e)?.Editor || 'text' in e || 'name' in e || 'mermaid' in e)
