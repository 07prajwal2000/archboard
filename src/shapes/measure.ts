/** Shared text measurement and style resolution helpers for SVG shapes. */
import type { Style } from '../core/types'

let ctx: CanvasRenderingContext2D | null | undefined

function getContext(): CanvasRenderingContext2D | null {
  if (ctx !== undefined) return ctx
  if (typeof document === 'undefined') {
    ctx = null
    return ctx
  }
  try {
    ctx = document.createElement('canvas').getContext('2d')
  } catch {
    ctx = null
  }
  return ctx
}

export const SANS_STACK = '"Inter", ui-sans-serif, system-ui, "Segoe UI", sans-serif'
export const MONO_STACK = 'ui-monospace, "Cascadia Code", "SF Mono", Menlo, Consolas, monospace'

/** Measures single-line text width using one cached 2D canvas context with a deterministic test fallback. */
export function measureText(
  text: string,
  fontSize = 13,
  font: 'sans' | 'mono' = 'sans',
  weight: 400 | 500 | 600 = 400,
): number {
  if (!text) return 0
  const c = getContext()
  if (c) {
    c.font = `${weight} ${fontSize}px ${font === 'mono' ? MONO_STACK : SANS_STACK}`
    return c.measureText(text).width
  }
  // Fallback for Node/vitest where canvas 2D is unavailable.
  const factor = font === 'mono' ? 0.62 : weight >= 600 ? 0.58 : 0.54
  return text.length * fontSize * factor
}

/** Truncates text with an ellipsis to fit maxWidth without using foreignObject clipping. */
export function fitText(
  text: string,
  maxWidth: number,
  fontSize = 13,
  font: 'sans' | 'mono' = 'sans',
  weight: 400 | 500 | 600 = 400,
): string {
  if (!text || maxWidth <= 0) return ''
  if (measureText(text, fontSize, font, weight) <= maxWidth) return text
  const ell = '…'
  const ellW = measureText(ell, fontSize, font, weight)
  if (ellW >= maxWidth) return ''
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (measureText(text.slice(0, mid), fontSize, font, weight) + ellW <= maxWidth) lo = mid
    else hi = mid - 1
  }
  return lo > 0 ? text.slice(0, lo).trimEnd() + ell : ''
}

export function resolveStroke(style: Style, fallback = 'var(--color-ink)'): string {
  if (style.stroke === 'none') return 'none'
  return style.stroke === 'auto' ? fallback : style.stroke
}

export function resolveFill(style: Style, fallback = 'var(--color-panel)'): string {
  if (style.fill === 'none') return fallback
  return style.fill === 'auto' ? fallback : style.fill
}

export function dashArray(dash: Style['dash'], strokeWidth = 1.5): string | undefined {
  if (dash === 'dashed') return `${Math.max(4, strokeWidth * 3.5)} ${Math.max(3, strokeWidth * 2.5)}`
  if (dash === 'dotted') return `${Math.max(1.2, strokeWidth)} ${Math.max(2.5, strokeWidth * 2.2)}`
  return undefined
}

export function fontFamily(font: Style['font']): string {
  return font === 'mono' ? MONO_STACK : SANS_STACK
}

export function fontAnchor(align: Style['align']): 'start' | 'middle' | 'end' {
  if (align === 'left') return 'start'
  if (align === 'right') return 'end'
  return 'middle'
}

export const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 10)
