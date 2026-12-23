/** Pointer interaction. Every press starts a Drag, which owns the pointer until it ends. */
import { addElements, makeElement, byId, cloneElements, updateElements, type ElementPatch } from '../core/commands'
import { beginGesture, cancelGesture, change, commitGesture, setSelection, setTool, useStore } from '../core/store'
import type { Box, Element, LineElement, Point, Tool } from '../core/types'
import { defOf, fit, isLine, minOf } from './box'
import { add, boxOf, centerOf, clamp, constrainAngle, contains, dist, handleDir, inBox, resizeBox, rotate, snapOffset, unit, type Handle } from './geometry'
import { laserEnd, laserMove, laserStart } from './laser'
import { linePatch, moveSegment, ownPoints, simplify, type Route } from './line'
import { adopt, bindAt, boundsOf, boundsOne, canEdit, frameAt, hits, moving, removeElements, routeOf, topHit, translate, unitOf, withChildren } from './scene'
import { createText, finishEdit, startEdit } from './edit'
import { clearTransient, pan, setView, toWorldPoint, useView, viewport, visibleBox, zoomAt } from './view'

export interface Mods { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }
interface Drag {
  move: (p: Point, e: Mods) => void
  /** Return true to keep going without a pressed button (click-click lines). */
  up?: (p: Point, e: Mods) => boolean | void
  down?: (p: Point, e: Mods) => void
  /** Enter, Escape or double-click while going without a button. */
  finish?: () => void
  cancel?: () => void
  /** Works inside a store gesture; if someone else ends that gesture the drag ends too. */
  edits?: boolean
  /** Wants every pointer position the browser merged into one event. */
  samples?: boolean
}

const GRID = 10
let drag: Drag | null = null
let last: { x: number; y: number } | null = null
const pointers = new Map<number, Point>()
let pinch: { d: number; mid: Point } | null = null
let space = false

const state = useStore.getState
const mod = (e: Mods) => e.ctrlKey || e.metaKey
const snapping = (e: Mods) => state().snap !== mod(e)
const px = (n: number) => n / viewport().zoom
export const isDragging = () => !!drag
/** Last pointer position over the canvas in client pixels, for paste. */
export const lastPointer = () => last

function stop() {
  drag = null
  clearTransient()
}
function abort() {
  const d = drag
  if (!d) return
  stop()
  if (d.edits) cancelGesture()
  d.cancel?.()
}
/** Switching tools completes a click-click line without undoing the switch. */
export function toolChanged() {
  const { tool } = state()
  if (drag?.finish) {
    drag.finish()
    if (state().tool !== tool) setTool(tool)
  }
  clearTransient()
  setView({ cursor: space ? 'grab' : cursorFor(tool) })
}
/** Ends a drag from the keyboard. True when there was one. */
export function endDrag(how: 'finish' | 'cancel') {
  if (!drag) return false
  if (drag.finish) drag.finish()
  else if (how === 'cancel') abort()
  return true
}
/** Undo, loading a document and the like close the store gesture under a running drag. */
const orphaned = () => !!drag?.edits && !state().gesture

export function onKeyMods(e: KeyboardEvent) {
  if (drag && last && !e.repeat) drag.move(toWorldPoint(last.x, last.y), e)
}
export function holdSpace(on: boolean) {
  if (space === on) return
  space = on
  if (!drag) setView({ cursor: on ? 'grab' : cursorFor(state().tool) })
}

// ---- pointer events ----

type Down = Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerId' | 'pointerType' | 'button' | 'pressure'> & Mods

export function pointerDown(e: Down) {
  last = { x: e.clientX, y: e.clientY }
  const p = toWorldPoint(e.clientX, e.clientY)
  finishEdit()
  if (e.pointerType === 'touch') {
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    if (pointers.size === 2) {
      abort()
      const [a, b] = [...pointers.values()]
      pinch = { d: dist(a, b), mid: centerOf(boxOf([a, b])) }
    }
    if (pointers.size > 1) return
  }
  if (orphaned()) stop()
  if (e.button === 1 || (e.button === 0 && (space || state().tool === 'hand'))) {
    // Panning in the middle of a click-click line keeps the line.
    const paused = drag
    startPan(e, paused)
    return
  }
  if (e.button === 2) {
    if (drag) return void endDrag('finish')
    // The one way to select something locked, so that the menu can unlock it.
    const hit = topHit(p, px(6), { locked: true }) ?? topHit(p, 0, { locked: true, interior: true })
    if (hit && !state().selection.includes(hit.id)) setSelection(hit.locked ? [hit.id] : unitOf(hit, useView.getState().entered))
    else if (!hit) setSelection([])
    return
  }
  if (e.button !== 0) return
  if (drag) return drag.down?.(p, e)
  tools[state().tool](p, e)
}

export function pointerMove(e: PointerEvent) {
  // Moving past an open menu must not move the spot it was opened at, which is where its Paste goes.
  if (!drag && !pinch && document.querySelector('[role=menu]:popover-open')) return
  last = { x: e.clientX, y: e.clientY }
  if (pointers.has(e.pointerId)) {
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    if (pinch) {
      if (pointers.size < 2) return
      const [a, b] = [...pointers.values()], mid = centerOf(boxOf([a, b])), d = dist(a, b)
      const { left, top } = useView.getState()
      pan(mid[0] - pinch.mid[0], mid[1] - pinch.mid[1])
      zoomAt(mid[0] - left, mid[1] - top, (viewport().zoom * d) / (pinch.d || d))
      pinch = { d, mid }
      return
    }
  }
  if (orphaned()) stop()
  if (!drag) return hover(toWorldPoint(e.clientX, e.clientY), e)
  const samples = drag.samples ? e.getCoalescedEvents?.() : null
  for (const s of samples?.length ? samples : [e]) {
    pressure = s.pressure
    drag.move(toWorldPoint(s.clientX, s.clientY), e)
  }
}

export function pointerUp(e: PointerEvent) {
  if (pointers.delete(e.pointerId) && pinch) {
    if (!pointers.size) pinch = null
    return
  }
  if (orphaned()) stop()
  const d = drag
  if (!d) return
  if (!d.up?.(toWorldPoint(e.clientX, e.clientY), e) && drag === d) stop()
}
export function pointerCancel(e: PointerEvent) {
  pointers.delete(e.pointerId)
  if (!pointers.size) pinch = null
  abort()
}

export function doubleClick(e: MouseEvent) {
  if (drag) return drag.finish?.()
  if (state().tool !== 'select') return
  const p = toWorldPoint(e.clientX, e.clientY), { entered } = useView.getState()
  // A line's middle handle sits right on its label, so lines go on to be edited.
  if (!selectedLine() && handleAt(p)) return
  const hit = topHit(p, px(6)) ?? topHit(p, 0, { interior: true })
  if (!hit) return createText(p)
  const group = entered ? hit.groupIds[hit.groupIds.indexOf(entered) - 1] : hit.groupIds.at(-1)
  if (group) {
    setView({ entered: group })
    setSelection(unitOf(hit, group))
  } else if (canEdit(hit)) startEdit(hit.id)
}

// ---- hover ----

export const cursorFor = (t: Tool) => (t === 'select' ? 'default' : t === 'hand' ? 'grab' : t === 'text' ? 'text' : 'crosshair')

function hover(p: Point, e: Mods) {
  const { tool } = state()
  let cursor = space ? 'grab' : cursorFor(tool)
  if (tool === 'arrow') {
    const b = mod(e) ? null : bindAt(p, viewport().zoom)
    const old = useView.getState().target
    if (b || old) setView({ target: b && { id: b.id, at: b.at } })
  } else if (tool === 'select' && !space) {
    const h = handleAt(p)
    if (h) cursor = h.cursor
    else if (topHit(p, px(6)) || inSelection(p)) cursor = 'move'
  }
  if (cursor !== useView.getState().cursor) setView({ cursor })
}

// ---- selection box and its handles ----

export interface SelectionBox { box: Box; angle: number; els: Element[] }
/** The box handles sit on. Null when there is nothing to resize: no selection, or a single line. */
export function selectionBox(): SelectionBox | null {
  const { selection, doc } = state()
  if (!selection.length) return null
  const ids = new Set(selection), els = doc.elements.filter((e) => ids.has(e.id))
  if (!els.length || (els.length === 1 && isLine(els[0]))) return null
  if (els.length === 1) {
    const e = fit(els[0])
    return { box: e, angle: e.angle, els }
  }
  return { box: boundsOf(els), angle: 0, els }
}
/** Screen gap between an element and its selection box. Wider than a handle's reach, so pressing the outline always moves. */
export const GAP = 7
export const ROTATE_GAP = 24
export const HANDLES: Handle[] = ['nw', 'ne', 'se', 'sw', 'n', 'e', 's', 'w']

/** Handles that fit on screen and make sense for this selection, in world space. */
export function handlesOf({ box, angle, els }: SelectionBox, zoom: number): { h: Handle; p: Point }[] {
  if (els.every((e) => e.locked)) return []
  const c = centerOf(box), text = els.length === 1 && els[0].type === 'text'
  return HANDLES.filter((h) => {
    if (h.length === 2) return true
    if (h === 'n' || h === 's') return !text && box.w * zoom > 40
    return box.h * zoom > (text ? 12 : 40)
  }).map((h) => {
    const [x, y] = handleDir(h), g = GAP / zoom
    return { h, p: rotate([c[0] + x * (box.w / 2 + g), c[1] + y * (box.h / 2 + g)], c, angle) }
  })
}
export function rotateHandle({ box, angle }: SelectionBox, zoom: number): Point {
  const c = centerOf(box)
  return rotate([c[0], box.y - (GAP + ROTATE_GAP) / zoom], c, angle)
}

/** The line whose points can be dragged: selected on its own and not locked. */
export function selectedLine(): LineElement | null {
  const { selection } = state()
  const e = selection.length === 1 ? byId(selection[0]) : undefined
  return isLine(e) && !e.locked ? e : null
}
export interface LineHandle { p: Point; kind: 'point' | 'mid'; i: number }
/** Ends and corners, plus a midpoint per segment: inserting on straight and curved lines, sliding on elbows. */
export function lineHandles(e: LineElement, route: Route, zoom: number): LineHandle[] {
  const { pts } = route, n = pts.length, elbow = e.routing === 'elbow'
  const points = pts.flatMap((p, i): LineHandle[] => (elbow && i > 0 && i < n - 1 ? [] : [{ p, kind: 'point', i }]))
  const mids = pts.slice(1).flatMap((q, i): LineHandle[] => {
    if (dist(pts[i], q) * zoom < 28) return []
    const p: Point = route.cubics ? route.poly[i * 20 + 10] : [(pts[i][0] + q[0]) / 2, (pts[i][1] + q[1]) / 2]
    return [{ p, kind: 'mid', i }]
  })
  return [...points, ...mids]
}

type Target = { cursor: string; start: (p: Point, e: Mods) => void }
function handleAt(p: Point): Target | null {
  const zoom = viewport().zoom, reach = px(pointers.size ? 16 : 6.5)
  const line = selectedLine()
  if (line) {
    const h = lineHandles(line, routeOf(line), zoom).find((q) => dist(q.p, p) <= reach)
    if (!h) return null
    if (h.kind === 'mid') return { cursor: 'pointer', start: (q) => bend(line, h.i, q) }
    return { cursor: 'pointer', start: () => dragPoint(line, h.i) }
  }
  const s = selectionBox()
  if (!s || s.els.every((e) => e.locked)) return null
  if (dist(rotateHandle(s, zoom), p) <= reach) return { cursor: 'grab', start: (q) => rotateDrag(s, q) }
  const hit = handlesOf(s, zoom).find((q) => dist(q.p, p) <= reach)
  if (!hit) return null
  const [x, y] = rotate(handleDir(hit.h), [0, 0], s.angle)
  const turn = ((Math.round((Math.atan2(y, x) / Math.PI) * 4) % 4) + 4) % 4
  return { cursor: ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][turn], start: (q) => resizeDrag(s, hit.h, q) }
}
function inSelection(p: Point) {
  const s = selectionBox()
  return !!s && s.els.some((e) => !e.locked) && inBox(rotate(p, centerOf(s.box), -s.angle), s.box)
}

// ---- drags ----

const begin = (d: Drag) => {
  drag = d
  if (d.edits) {
    beginGesture()
    setView({ busy: true })
  }
}
/** Ignores jitter: calls back only once the pointer has really moved. */
const started = (from: Point) => {
  let on = false
  return (p: Point) => (on ||= dist(from, p) > px(4))
}
const done = (ids?: string[]) => {
  if (ids) adopt(ids)
  commitGesture()
}
/** Boxes to align with: what is on screen and not itself being dragged. */
function neighbours(exclude: Set<string>): Box[] {
  const seen = visibleBox()
  return state().doc.elements.filter((e) => !exclude.has(e.id) && !isLine(e) && e.type !== 'draw')
    .map((e) => boundsOne(e)).filter((b) => contains({ x: seen.x - b.w, y: seen.y - b.h, w: seen.w + b.w * 2, h: seen.h + b.h * 2 }, b))
}
const snapTo = (xs: number[], ys: number[], self: Box, others: Box[], e: Mods) => {
  const s = snapping(e) ? snapOffset(xs, ys, self, others, px(6), GRID) : { dx: 0, dy: 0, guides: [] }
  setView({ guides: s.guides })
  return s
}
const gridPoint = (p: Point, e: Mods): Point => (snapping(e) ? [Math.round(p[0] / GRID) * GRID, Math.round(p[1] / GRID) * GRID] : p)

function startPan(e: Down, paused: Drag | null) {
  let at: Point = [e.clientX, e.clientY]
  setView({ cursor: 'grabbing' })
  const end = () => {
    drag = paused
    setView({ cursor: space ? 'grab' : cursorFor(state().tool) })
    return !!paused
  }
  drag = {
    move() {
      if (!last) return
      pan(last.x - at[0], last.y - at[1])
      at = [last.x, last.y]
    },
    up: end,
    cancel: end,
  }
}

function select(p: Point, e: Mods) {
  const handle = handleAt(p)
  if (handle) return handle.start(p, e)
  const { selection } = state(), { entered } = useView.getState()
  const hit = topHit(p, px(6))
  if (!hit) {
    if (!e.shiftKey && inSelection(p)) return moveDrag(p, () => {
      setSelection([])
      setView({ entered: null })
    })
    return marquee(p, e)
  }
  if (entered && !hit.groupIds.includes(entered)) setView({ entered: null })
  const ids = unitOf(hit, useView.getState().entered), had = ids.every((id) => selection.includes(id))
  if (!had) setSelection(e.shiftKey ? [...new Set([...selection, ...ids])] : ids)
  // A click on something already selected acts on release, since the press may start a drag of everything.
  const click = () => {
    if (had) setSelection(e.shiftKey ? state().selection.filter((id) => !ids.includes(id)) : ids)
  }
  const line = selectedLine()
  // An attached line cannot be moved without tearing it off, so dragging it bends it instead.
  if (!e.shiftKey && line && line === hit && (line.start || line.end)) {
    const { pts, poly, cubics } = routeOf(line)
    let i = 0, best = Infinity
    for (let k = 1; k < poly.length; k++) {
      const d = distToSegment(p, poly[k - 1], poly[k])
      if (d < best) {
        best = d
        i = cubics ? Math.floor((k - 1) / 20) : k - 1
      }
    }
    return bend(line, Math.min(i, pts.length - 2), p)
  }
  moveDrag(p, click)
}
const distToSegment = (p: Point, a: Point, b: Point) => {
  const u = unit(a, b), t = clamp((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], 0, dist(a, b))
  return dist(p, add(a, u, t))
}

function marquee(from: Point, e: Mods) {
  const keep = e.shiftKey ? state().selection : []
  setSelection(keep)
  if (!e.shiftKey) setView({ entered: null })
  const { entered } = useView.getState()
  const all = state().doc.elements.filter((o) => !o.locked && (!entered || o.groupIds.includes(entered)))
  begin({
    move(p) {
      const box = boxOf([from, p])
      setView({ marquee: box })
      const inside = new Set(all.filter((o) => contains(box, boundsOne(o))).map((o) => o.id))
      const ids = new Set(keep)
      for (const o of all) if (inside.has(o.id)) {
        const unitIds = unitOf(o, entered)
        if (unitIds.every((id) => inside.has(id))) unitIds.forEach((id) => ids.add(id))
      }
      const now = state().selection
      if (ids.size !== now.length || now.some((id) => !ids.has(id))) setSelection([...ids])
    },
    cancel: () => setSelection(keep),
  })
}

function moveDrag(from: Point, click: () => void) {
  const go = started(from)
  let els: Element[] = [], box: Box | null = null, others: Box[] = [], ids: string[] = []
  begin({
    edits: true,
    move(p, e) {
      if (!go(p)) return
      if (!box) {
        ids = state().selection.filter((id) => !byId(id)?.locked)
        if (!ids.length) return
        if (e.altKey) {
          // The copy is what moves; the original stays where it was.
          const source = withChildren(ids), copies = cloneElements(source)
          change((s) => ({ elements: [...s.elements, ...copies] }))
          ids = copies.filter((_, i) => ids.includes(source[i].id)).map((c) => c.id)
          setSelection(ids)
        }
        els = moving(ids)
        box = boundsOf(els.filter((o) => ids.includes(o.id)))
        others = neighbours(new Set(els.map((o) => o.id)))
      }
      let dx = p[0] - from[0], dy = p[1] - from[1]
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0)
      const b = { ...box, x: box.x + dx, y: box.y + dy }
      const s = snapTo([b.x, b.x + b.w / 2, b.x + b.w], [b.y, b.y + b.h / 2, b.y + b.h], b, others, e)
      if (!e.shiftKey || dx) dx += s.dx
      if (!e.shiftKey || dy) dy += s.dy
      translate(els, dx, dy)
      const frame = frameAt([box.x + dx + box.w / 2, box.y + dy + box.h / 2], ids.length === 1 ? byId(ids[0]) : undefined)
      setView({ target: frame && !els.some((o) => o.id === frame.id) ? { id: frame.id } : null })
    },
    up() {
      if (box) return done(ids)
      cancelGesture()
      click()
    },
  })
}

function resizeDrag({ box, angle, els: all }: SelectionBox, handle: Handle, from: Point) {
  const els = all.filter((e) => !e.locked), one = els.length === 1 && all.length === 1 ? els[0] : null
  const others = neighbours(new Set(els.map((e) => e.id))), [hx, hy] = handleDir(handle)
  const corner = !!hx && !!hy
  begin({
    edits: true,
    move(p, e) {
      let d: Point = [p[0] - from[0], p[1] - from[1]]
      if (!angle) {
        const x = (hx > 0 ? box.x + box.w : box.x) + d[0], y = (hy > 0 ? box.y + box.h : box.y) + d[1]
        const s = snapTo(hx ? [x] : [], hy ? [y] : [], { x, y, w: 0, h: 0 }, others, e)
        d = [d[0] + s.dx, d[1] + s.dy]
      } else setView({ guides: [] })
      // Pictures and text look wrong when stretched, so for them shift frees the proportions instead of keeping them.
      const rigid = one ? one.type === 'image' || (one.type === 'text' && corner) : els.some((o) => o.angle % Math.PI !== 0)
      const ratio = one?.type === 'text' ? corner : one?.type === 'image' ? corner !== e.shiftKey : rigid || e.shiftKey
      const opts = { ratio, fromCenter: e.altKey }
      if (one) return updateElements({ [one.id]: resizeOne(one, box, angle, handle, d, opts) })
      const to = resizeBox(box, 0, handle, d, { ...opts, min: { w: 8, h: 8 } })
      const sx = box.w ? to.w / box.w : 1, sy = box.h ? to.h / box.h : 1
      const map = ([x, y]: Point): Point => [to.x + (x - box.x) * sx, to.y + (y - box.y) * sy]
      updateElements(Object.fromEntries(els.map((o) => [o.id, scaleOne(o, map, sx, sy, ratio)])))
    },
    up: () => done(els.map((e) => e.id)),
  })
}

function resizeOne(e: Element, box: Box, angle: number, handle: Handle, d: Point, opts: { ratio: boolean; fromCenter: boolean }): ElementPatch {
  if (e.type === 'text') {
    if (!opts.ratio) return { ...resizeBox(box, angle, handle, d, { ...opts, min: { w: e.style.fontSize, h: 1 } }), autoWidth: false }
    const to = resizeBox(box, angle, handle, d, { ...opts, min: { w: 1, h: 8 } })
    return { x: to.x, y: to.y, w: to.w, h: to.h, style: { fontSize: Math.max(4, Math.round(e.style.fontSize * (to.h / box.h) * 10) / 10) } }
  }
  const free = resizeBox(box, angle, handle, d, opts)
  // Content can wrap into more rows as the width shrinks, so the least height depends on the width.
  const { w } = minOf(e), { h } = minOf({ ...e, w: Math.max(w, free.w) })
  const to = resizeBox(box, angle, handle, d, { ...opts, min: { w: Math.max(w, defOf(e) ? 0 : 4), h: Math.max(h, defOf(e) ? 0 : 4) } })
  return { x: to.x, y: to.y, w: to.w, h: to.h }
}

function scaleOne(e: Element, map: (p: Point) => Point, sx: number, sy: number, uniform: boolean): ElementPatch {
  if (isLine(e)) return linePatch(ownPoints(e).map(map))
  const f = fit(e), c = map(centerOf(f))
  // On its side, an element's width runs along the other axis.
  const side = Math.abs(Math.sin(f.angle)) > 0.7
  let w = f.w * (side ? sy : sx), h = f.h * (side ? sx : sy)
  if (e.type === 'text') {
    if (uniform) return { x: c[0] - w / 2, y: c[1] - h / 2, w, h, style: { fontSize: e.style.fontSize * sx } }
    ;[w, h] = [f.w, f.h]
  }
  const min = minOf({ ...e, w })
  w = Math.max(w, min.w)
  h = Math.max(h, min.h)
  return { x: c[0] - w / 2, y: c[1] - h / 2, w, h }
}

/** Turns elements about a point. Lines store the turn in their points. */
export function rotated(els: Element[], c: Point, a: number): Record<string, ElementPatch> {
  return Object.fromEntries(els.map((e) => {
    if (isLine(e)) {
      const pts = ownPoints(e).map((p) => rotate(p, c, a))
      return [e.id, linePatch(e.routing === 'elbow' ? [pts[0], pts.at(-1)!] : pts)]
    }
    const f = fit(e), [x, y] = rotate(centerOf(f), c, a), full = Math.PI * 2
    return [e.id, { x: x - f.w / 2, y: y - f.h / 2, w: f.w, h: f.h, angle: (((f.angle + a) % full) + full) % full }]
  }))
}

function rotateDrag({ box, angle, els }: SelectionBox, from: Point) {
  const c = centerOf(box), turn = (p: Point) => Math.atan2(p[1] - c[1], p[0] - c[0]), a0 = turn(from)
  const set = moving(els.filter((e) => !e.locked).map((e) => e.id))
  begin({
    edits: true,
    move(p, e) {
      let a = turn(p) - a0
      const step = Math.PI / 12
      if (e.shiftKey) a = Math.round((angle + a) / step) * step - angle
      updateElements(rotated(set, c, a))
    },
    up: () => done(),
  })
}

// ---- lines ----

/** Points to store after an edit: an elbow with nothing between its ends goes back to automatic routing. */
const setPoints = (id: string, pts: Point[], extra: ElementPatch = {}) => updateElements({ [id]: { ...linePatch(pts), ...extra } })

function dragPoint(line: LineElement, i: number) {
  const elbow = line.routing === 'elbow'
  // Automatic elbows only store their ends.
  const base = elbow && line.points.length <= 2 ? [routeOf(line).pts[0], routeOf(line).pts.at(-1)!] : routeOf(line).pts
  const at = elbow && i > 0 ? base.length - 1 : i, end = at === 0 ? 'start' : at === base.length - 1 ? 'end' : null
  const far = at === 0 ? base.at(-1)! : base[0]
  let pts = base
  begin({
    edits: true,
    move(p, e) {
      const bound = end && line.type === 'arrow' && !mod(e) ? bindAt(p, viewport().zoom, far) : null
      const q = bound ? bound.at : e.shiftKey && !elbow ? constrainAngle(base[at === 0 ? 1 : at - 1], p) : gridPoint(p, e)
      pts = base.with(at, q)
      setView({ target: bound && { id: bound.id, at: bound.at } })
      setPoints(line.id, pts, end ? { [end]: bound?.binding ?? null } : {})
    },
    up() {
      // Dropping a point on its neighbour removes it.
      if (!elbow && !end && [at - 1, at + 1].some((k) => dist(pts[at], pts[k]) < px(8))) setPoints(line.id, pts.toSpliced(at, 1))
      done()
    },
  })
}

/** Drags segment `i`: slides it on an elbow, adds a point on other lines. */
function bend(line: LineElement, i: number, from: Point) {
  const { pts } = routeOf(line), go = started(from)
  let out = pts
  begin({
    edits: true,
    move(p, e) {
      if (!go(p)) return
      const q = gridPoint(p, e)
      out = line.routing === 'elbow' ? moveSegment(pts, i, q) : pts.toSpliced(i + 1, 0, q)
      setPoints(line.id, out)
    },
    up() {
      if (line.routing === 'straight' && out !== pts && distToSegment(out[i + 1], pts[i], pts[i + 1]) < px(4)) setPoints(line.id, pts)
      done()
    },
  })
}

function drawLine(type: 'line' | 'arrow', from: Point, e: Mods) {
  const zoom = viewport().zoom
  const attach = (p: Point, m: Mods, other?: Point) => (type === 'arrow' && !mod(m) ? bindAt(p, zoom, other) : null)
  const first = attach(from, e)
  let pts: Point[] = [first?.at ?? gridPoint(from, e)], tip = pts[0], bound: ReturnType<typeof bindAt> = null
  let sticky = false, press: Point | null = from
  begin({ edits: true, move() {} })
  const [id] = addElements([{ type, ...linePatch([tip, tip]), start: first?.binding ?? null }])
  const elbow = (byId(id) as LineElement).routing === 'elbow'
  const show = () => setPoints(id, [...pts, tip], { end: bound?.binding ?? null })
  const finish = () => {
    // The floating point of a click-click line was never placed.
    if (sticky) bound = null
    const all = sticky ? pts : [...pts, tip]
    const kept = all.filter((p, i) => !i || dist(p, all[i - 1]) > px(2))
    if (kept.length < 2) return abort()
    setPoints(id, elbow ? [kept[0], kept.at(-1)!] : simplifyStraight(kept), { end: bound?.binding ?? null })
    settle([id])
  }
  drag = {
    edits: true,
    move(p, m) {
      bound = attach(p, m, pts[0])
      const prev = pts.at(-1)!
      tip = bound?.at ?? (m.shiftKey ? constrainAngle(prev, p) : gridPoint(p, m))
      setView({ target: bound && { id: bound.id, at: bound.at } })
      show()
    },
    up(p) {
      if (!sticky && press && dist(press, p) <= px(4)) return (sticky = true)
      if (sticky) return true
      finish()
    },
    down(p, m) {
      press = p
      drag!.move(p, m)
      const placed = bound
      pts = [...pts, tip]
      // An elbow has two ends and nothing to place between them; reaching an element also completes the line.
      if (elbow || placed) {
        sticky = false
        pts.pop()
        finish()
      }
    },
    finish,
  }
}
const simplifyStraight = (pts: Point[]) => (pts.length > 2 ? simplify(pts) : pts)

/** Ends a creation drag: keep the element selected and give the tool back unless it is locked. */
function settle(ids: string[], adopts = true) {
  if (adopts) adopt(ids)
  commitGesture()
  stop()
  if (state().toolLocked) return
  setTool('select')
  setSelection(ids)
}

// ---- creating ----

function create(type: 'rect' | 'ellipse' | 'diamond' | 'note' | 'frame', at: Point, e: Mods) {
  const others = neighbours(new Set())
  const snapPoint = (p: Point, m: Mods): Point => {
    const s = snapTo([p[0]], [p[1]], { x: p[0], y: p[1], w: 0, h: 0 }, others, m)
    return [p[0] + s.dx, p[1] + s.dy]
  }
  const from = snapPoint(at, e), go = started(at)
  let id = ''
  begin({
    edits: true,
    move(p, m) {
      if (!go(p)) return
      if (!id) [id] = addElements([{ type, x: from[0], y: from[1], w: 1, h: 1 }], false)
      let [dx, dy] = add(snapPoint(p, m), from, -1)
      if (m.shiftKey) {
        const side = Math.max(Math.abs(dx), Math.abs(dy))
        dx = side * (Math.sign(dx) || 1)
        dy = side * (Math.sign(dy) || 1)
      }
      const b = boxOf([m.altKey ? [from[0] - dx, from[1] - dy] : from, [from[0] + dx, from[1] + dy]])
      updateElements({ [id]: { ...b, w: Math.max(1, b.w), h: Math.max(1, b.h) } })
    },
    up() {
      if (type === 'note') return finishNote(id, at)
      if (!id) {
        cancelGesture()
        if (!state().toolLocked) setTool('select')
        return
      }
      if (type === 'frame') enclose(id)
      settle([id])
    },
  })
}

/**
 * A click places a note of the default size. Typing starts at once, and the gesture stays open into the
 * editing session, so that one undo takes the note and its text away together.
 */
function finishNote(id: string, [x, y]: Point) {
  if (!id) {
    const { w, h } = makeElement({ type: 'note' })
    ;[id] = addElements([{ type: 'note', x: x - w / 2, y: y - h / 2 }], false)
  }
  adopt([id])
  stop()
  if (!state().toolLocked) setTool('select')
  startEdit(id)
}

/** A new frame takes in what it was drawn around, and goes behind it. */
function enclose(id: string) {
  const frame = byId(id)!
  const inside = state().doc.elements.filter((e) => e !== frame && !e.locked && contains(frame, boundsOne(e))
    && (!e.frameId || !contains(frame, byId(e.frameId) ?? frame)))
  if (!inside.length) return
  updateElements(Object.fromEntries(inside.map((e) => [e.id, { frameId: id }])))
  change(({ elements }) => {
    const rest = elements.filter((e) => e.id !== id), at = rest.findIndex((e) => e.frameId === id)
    return { elements: rest.toSpliced(at, 0, byId(id)!) }
  })
}

let pressure = 0.5
function freehand(from: Point, e: Mods) {
  const pen = (e as PointerEvent).pointerType === 'pen'
  const pts: Point[] = [from], pressures = pen ? [(e as PointerEvent).pressure] : []
  begin({ edits: true, move() {} })
  const [id] = addElements([{ type: 'draw', x: from[0], y: from[1], points: [[0, 0]], pressures }], false)
  const show = () => updateElements({ [id]: { ...linePatch(pts), pressures: [...pressures] } })
  drag = {
    samples: true,
    edits: true,
    move(p, m) {
      if (m.shiftKey) {
        pts.length = 1
        pressures.length = pen ? 1 : 0
        p = constrainAngle(from, p)
      } else if (dist(p, pts.at(-1)!) < px(0.7)) return
      pts.push(p)
      if (pen) pressures.push(pressure)
      show()
    },
    up() {
      // Drawing is many strokes in a row, so unlike shapes the tool stays.
      adopt([id])
      commitGesture()
      stop()
    },
  }
}

function erase(from: Point) {
  const gone = new Set<string>()
  let at = from
  const sweep = (p: Point) => {
    const steps = Math.max(1, Math.ceil(dist(at, p) / px(4))), size = gone.size
    for (let i = 1; i <= steps; i++) {
      const q = add(at, [p[0] - at[0], p[1] - at[1]], i / steps)
      for (const e of state().doc.elements)
        if (!e.locked && !gone.has(e.id) && hits(e, q, px(4))) unitOf(e, null).forEach((id) => gone.add(id))
    }
    at = p
    if (gone.size !== size) setView({ erasing: new Set(gone) })
  }
  begin({ move: sweep, up: () => void (gone.size && removeElements([...gone])) })
  sweep(from)
}

function laser(from: Point) {
  laserStart(from)
  begin({ samples: true, move: laserMove, up: laserEnd, cancel: laserEnd })
}

const tools: Record<Tool, (p: Point, e: Mods) => void> = {
  select, hand() {}, eraser: erase, laser,
  rect: (p, e) => create('rect', p, e), ellipse: (p, e) => create('ellipse', p, e),
  diamond: (p, e) => create('diamond', p, e), note: (p, e) => create('note', p, e), frame: (p, e) => create('frame', p, e),
  line: (p, e) => drawLine('line', p, e), arrow: (p, e) => drawLine('arrow', p, e),
  draw: freehand,
  // On release: the press itself still moves focus to the canvas, which would close the editor again.
  text: () => begin({
    move() {},
    up(p) {
      const hit = topHit(p, 0)
      if (hit?.type !== 'text') return createText(p)
      setTool('select')
      startEdit(hit.id)
    },
  }),
}
