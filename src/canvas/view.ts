/** Viewport math plus everything on screen that is not part of the document. */
import { create } from 'zustand'
import type { CanvasApi } from '../core/contracts'
import { setViewport, useStore } from '../core/store'
import type { Box, Element, Point, Viewport } from '../core/types'
import { clamp, type Guide } from './geometry'
import { boundsOf } from './scene'

export interface View {
  /** Canvas position and size in client pixels. */
  left: number; top: number; w: number; h: number
  cursor: string
  guides: Guide[]
  marquee: Box | null
  /** Elements something outside the canvas points at, such as a chat chip under the pointer. */
  highlight: readonly string[]
  /** Element an arrow end would attach to, or a frame that would adopt what is dragged. */
  target: { id: string; at?: Point } | null
  erasing: ReadonlySet<string>
  /** Group opened by double-click; clicks select inside it. */
  entered: string | null
  /** A drag is in progress, so handles hide. */
  busy: boolean
}
const none: ReadonlySet<string> = new Set()
export const useView = create<View>()(() => ({
  left: 0, top: 0, w: typeof window === 'undefined' ? 1200 : window.innerWidth, h: typeof window === 'undefined' ? 800 : window.innerHeight,
  cursor: 'default', guides: [], marquee: null, highlight: [], target: null, erasing: none, entered: null, busy: false,
}))
export const setView = useView.setState
export const setHighlight = (ids: readonly string[]) => setView({ highlight: ids })
export const clearTransient = () => setView({ guides: [], marquee: null, target: null, erasing: none, busy: false })

export const viewport = () => useStore.getState().doc.viewport
export function toWorldPoint(clientX: number, clientY: number, v: Viewport = viewport()): Point {
  const { left, top } = useView.getState()
  return [(clientX - left) / v.zoom - v.x, (clientY - top) / v.zoom - v.y]
}
export const toScreen = ([x, y]: Point, v: Viewport): Point => [(x + v.x) * v.zoom, (y + v.y) * v.zoom]
export function visibleBox(v = viewport()): Box {
  const { w, h } = useView.getState()
  return { x: -v.x, y: -v.y, w: w / v.zoom, h: h / v.zoom }
}

export function pan(dx: number, dy: number) {
  const v = viewport()
  setViewport({ ...v, x: v.x + dx / v.zoom, y: v.y + dy / v.zoom })
}
/** Zooms while the world point under (sx, sy), in canvas pixels, stays put. */
export function zoomAt(sx: number, sy: number, zoom: number) {
  const v = viewport(), z = clamp(zoom, 0.1, 30)
  setViewport({ zoom: z, x: v.x + sx / z - sx / v.zoom, y: v.y + sy / z - sy / v.zoom })
}
export function zoomCentered(zoom: number) {
  const { w, h } = useView.getState()
  zoomAt(w / 2, h / 2, zoom)
}
/** The viewport that shows a box clear of the toolbar above and the zoom control below. */
export function fitBox(b: Box, maxZoom: number): Viewport {
  const { w, h, top } = useView.getState()
  const margin = Math.min(80, w / 8, h / 8)
  // Measured, since a narrow toolbar is taller than the margin there.
  const bar = globalThis.document?.querySelector?.('[role=toolbar]')?.getBoundingClientRect()
  const above = Math.max(margin, bar ? bar.bottom - top + 16 : 0), below = Math.max(margin, 56)
  const zoom = clamp(Math.min((w - margin * 2) / Math.max(b.w, 1), (h - above - below) / Math.max(b.h, 1)), 0.1, maxZoom)
  return { zoom, x: w / 2 / zoom - b.x - b.w / 2, y: (above + (h - above - below) / 2) / zoom - b.y - b.h / 2 }
}
export const showBox = (b: Box, maxZoom: number) => setViewport(fitBox(b, maxZoom))
/** How a diagram is first shown: whole, and never above 100%. */
export const fitViewport = (elements: Element[]): Viewport =>
  elements.length ? fitBox(boundsOf(elements), 1) : { x: 0, y: 0, zoom: 1 }

export const canvasApi: CanvasApi = {
  zoomTo: zoomCentered,
  zoomIn: () => zoomCentered(viewport().zoom * 1.2),
  zoomOut: () => zoomCentered(viewport().zoom / 1.2),
  zoomToFit(ids) {
    const all = useStore.getState().doc.elements, els = ids ? all.filter((e) => ids.includes(e.id)) : all
    if (ids && els.length) showBox(boundsOf(els), 2)
    else setViewport(fitViewport(els))
  },
  center() {
    const b = visibleBox()
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  },
  screenToWorld(x, y) {
    const [wx, wy] = toWorldPoint(x, y)
    return { x: wx, y: wy }
  },
}
