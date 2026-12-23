/** The embed's address parameters and view maths. Nothing here touches the DOM. */

export function readParams(search: string) {
  const q = new URLSearchParams(search), theme = q.get('theme')
  return {
    url: q.get('url') || null,
    /** Null follows the reader's system. */
    theme: theme === 'light' || theme === 'dark' ? theme : null,
    controls: q.get('controls') !== '0',
  } as const
}

/** Top left of the picture in frame pixels, and its scale. */
export interface View { x: number; y: number; zoom: number }
export interface Size { w: number; h: number }

const MARGIN = 8
/** Kept free below for the controls, so that they cover nothing of a diagram that was just fitted. */
const BAR = 36
const MAX_ZOOM = 16

/** The whole picture, centered, never above 100%. */
export function fit(frame: Size, picture: Size): View {
  const w = Math.max(1, frame.w - MARGIN * 2), h = Math.max(1, frame.h - MARGIN - BAR)
  const zoom = Math.min(1, w / picture.w, h / picture.h)
  return { zoom, x: (frame.w - picture.w * zoom) / 2, y: MARGIN + (h - picture.h * zoom) / 2 }
}

/** Zooms while the point of the picture under (x, y) stays put. A very large diagram may fit below 10%. */
export function zoomAt(v: View, x: number, y: number, factor: number, fitted: number): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(Math.min(0.1, fitted), v.zoom * factor)), k = zoom / v.zoom
  return { zoom, x: x - (x - v.x) * k, y: y - (y - v.y) * k }
}
