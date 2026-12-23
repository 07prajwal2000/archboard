/** Geometry of single elements that do not depend on others (everything but lines). */
import type { ShapeDef } from '../core/contracts'
import type { Box, DrawElement, Element, LineElement, Point, Style } from '../core/types'
import { shapes } from '../shapes'
import { boxOf, centerOf, corners, rotate } from './geometry'
import { layoutText, type TextLayout } from './text'

export const isLine = (e: Element | undefined): e is LineElement => e?.type === 'line' || e?.type === 'arrow'
export const defOf = (e: Element) => shapes[e.type] as ShapeDef | undefined

/** The field that in-place text editing writes to. */
export const textField = (e: Element) => ('text' in e ? 'text' : 'name' in e ? 'name' : null)
export const textOf = (e: Element): string => ('text' in e ? e.text : 'name' in e ? e.name : '')

const PAD = 8
const NOTE_PAD = 12
/** Fraction of the box, per axis, that text may use inside each outline. */
const INSET: Partial<Record<Element['type'], number>> = { ellipse: Math.SQRT1_2, diamond: 0.5 }

/** Smallest size the content allows at the element's current width. */
export function minOf(e: Element): { w: number; h: number } {
  const def = defOf(e)
  if (def?.minSize) return def.minSize(e)
  if (e.type === 'text') {
    const t = layoutText(e.text || ' ', e.style, e.autoWidth ? undefined : e.w)
    return { w: e.autoWidth ? Math.max(t.w, 2) : e.style.fontSize, h: t.h }
  }
  if (e.type === 'note') {
    const w = e.style.fontSize + NOTE_PAD * 2
    // Never less than one line, so the caret of an empty note is on its paper.
    return { w, h: layoutText(e.text, e.style, Math.max(e.w, w) - NOTE_PAD * 2).h + NOTE_PAD * 2 }
  }
  if (e.type === 'rect' || e.type === 'ellipse' || e.type === 'diamond') {
    const k = INSET[e.type] ?? 1
    if (!e.text) return { w: 1, h: 1 }
    return { w: e.style.fontSize + PAD * 2, h: (layoutText(e.text, e.style, e.w * k - PAD * 2).h + PAD) / k }
  }
  return { w: 0, h: 0 }
}

const fitted = new WeakMap<Element, Element>()
/**
 * The element at the size it is really drawn: never smaller than its content. Stored sizes may lag behind
 * (a table created with h: 0, a font size changed in the inspector), so all geometry goes through here.
 */
export function fit<E extends Element>(e: E): E {
  let f = fitted.get(e)
  if (!f) {
    const min = minOf(e)
    const w = e.type === 'text' && e.autoWidth ? min.w : Math.max(e.w, min.w)
    const h = e.type === 'text' ? min.h : Math.max(e.h, min.h)
    f = w === e.w && h === e.h ? e : { ...e, w, h }
    fitted.set(e, f)
  }
  return f as E
}

export interface Label extends TextLayout { x: number; y: number; maxWidth: number; align: Style['align']; style: Style }
/** Where an element's text goes, in world units before rotation. Structured shapes draw their own. */
export function labelOf(raw: Element): Label | null {
  const e = fit(raw), s = e.style
  if (e.type === 'text') {
    const t = layoutText(e.text, s, e.autoWidth ? undefined : e.w)
    return { ...t, x: e.x, y: e.y, maxWidth: e.w, align: s.align, style: s }
  }
  if (e.type === 'frame') {
    const style: Style = { ...s, fontSize: 12, align: 'left' }
    const t = layoutText(e.name, style)
    return { ...t, x: e.x, y: e.y - t.lh - 4, maxWidth: Math.max(t.w, 40), align: 'left', style }
  }
  if (e.type === 'note') {
    const w = e.w - NOTE_PAD * 2
    return { ...layoutText(e.text, s, w), x: e.x + NOTE_PAD, y: e.y + NOTE_PAD, maxWidth: w, align: s.align, style: s }
  }
  const field = textField(e)
  if (!field || isLine(e)) return null
  const w = Math.max(1, e.w * (INSET[e.type] ?? 1) - PAD * 2)
  const t = layoutText(textOf(e), s, w)
  return { ...t, x: e.x + (e.w - w) / 2, y: e.y + (e.h - t.h) / 2, maxWidth: w, align: s.align, style: s }
}

export const ELLIPSE_STEPS = 64
const outlines = new WeakMap<Element, Point[]>()
/** World-space polygon of the drawn outline, rotation included. */
export function outline(raw: Element): Point[] {
  let pts = outlines.get(raw)
  if (!pts) {
    const e = fit(raw), c = centerOf(e)
    if (e.type === 'ellipse') {
      pts = Array.from({ length: ELLIPSE_STEPS }, (_, i) => {
        const a = (i / ELLIPSE_STEPS) * Math.PI * 2
        return rotate([c[0] + (e.w / 2) * Math.cos(a), c[1] + (e.h / 2) * Math.sin(a)], c, e.angle)
      })
    } else if (e.type === 'diamond') {
      pts = ([[c[0], e.y], [e.x + e.w, c[1]], [c[0], e.y + e.h], [e.x, c[1]]] as Point[]).map((p) => rotate(p, c, e.angle))
    } else if (e.type === 'rect' && e.style.radius > 0) {
      const r = Math.min(e.style.radius, e.w / 2, e.h / 2)
      const arcs: Point[] = [[e.x + e.w - r, e.y + e.h - r], [e.x + r, e.y + e.h - r], [e.x + r, e.y + r], [e.x + e.w - r, e.y + r]]
      pts = arcs.flatMap(([x, y], q) => [0, 1, 2, 3, 4].map((i) => {
        const a = ((q + i / 4) * Math.PI) / 2
        return rotate([x + r * Math.cos(a), y + r * Math.sin(a)], c, e.angle)
      }))
    } else pts = corners(e, e.angle)
    outlines.set(raw, pts)
  }
  return pts
}

/** World points of a freehand stroke. Points scale to the box, so resizing only changes w and h. */
export function drawPoints(e: DrawElement): Point[] {
  const ext = boxOf(e.points)
  const sx = ext.w && e.w ? e.w / ext.w : 1, sy = ext.h && e.h ? e.h / ext.h : 1
  return e.points.map(([x, y]) => [e.x + ext.x + (x - ext.x) * sx, e.y + ext.y + (y - ext.y) * sy])
}
