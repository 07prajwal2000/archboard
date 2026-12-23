/** Text measuring and wrapping. Wrapping mirrors a browser textarea so in-place editing does not shift anything. */
import type { Style } from '../core/types'

const families = new Map<string, string>()
export function fontFamily(font: Style['font']) {
  let f = families.get(font)
  if (!f) {
    f = (typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(`--font-${font}`).trim())
      || (font === 'mono' ? 'monospace' : 'sans-serif')
    families.set(font, f)
  }
  return f
}

let ctx: CanvasRenderingContext2D | null | undefined
function context(style: TextStyle) {
  if (ctx === undefined) ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (ctx) {
    ctx.font = `${style.fontSize}px ${fontFamily(style.font)}`
    // Same unhinted advances as the scaled SVG text.
    ctx.textRendering = 'geometricPrecision'
  }
  return ctx
}

export type TextStyle = Pick<Style, 'font' | 'fontSize'>
export const lineHeight = (fontSize: number) => Math.round(fontSize * 1.35)

export interface TextLayout { lines: string[]; w: number; h: number; lh: number; baseline: number }

const layouts = new Map<string, TextLayout>()
/** Remembers results: moving an element makes a new object, but its text lays out exactly as before. */
export function layoutText(text: string, style: TextStyle, maxWidth = Infinity): TextLayout {
  const key = `${style.font} ${style.fontSize} ${maxWidth} ${text}`
  let t = layouts.get(key)
  if (!t) {
    if (layouts.size > 5000) layouts.clear()
    layouts.set(key, (t = measure(text, style, maxWidth)))
  }
  return t
}

function measure(text: string, style: TextStyle, maxWidth: number): TextLayout {
  const c = context(style), size = style.fontSize
  const width = (s: string) => (c ? c.measureText(s).width : s.length * size * 0.55)
  const lines = text.split('\n').flatMap((p) => wrap(p, maxWidth + 0.01, width))
  const m = c?.measureText('x')
  // Browsers round font metrics when they place lines in HTML; doing the same keeps the editor on top of the text.
  const ascent = Math.round(m?.fontBoundingBoxAscent ?? size * 0.95), descent = Math.round(m?.fontBoundingBoxDescent ?? size * 0.25)
  const lh = lineHeight(size)
  return {
    lines, lh, h: lines.length * lh, w: Math.max(0, ...lines.map(width)),
    baseline: Math.floor((lh - ascent - descent) / 2) + ascent,
  }
}

const TOKENS = /\s+|[\u3040-\u9fff\uac00-\ud7af]|[^\s\-\u3040-\u9fff\uac00-\ud7af]*-+|[^\s\-\u3040-\u9fff\uac00-\ud7af]+/g

export function wrap(paragraph: string, max: number, width: (s: string) => number): string[] {
  if (max === Infinity || width(paragraph) <= max) return [paragraph.trimEnd()]
  const lines: string[] = []
  let line = ''
  for (let word of paragraph.match(TOKENS) ?? []) {
    // Spaces hang past the edge instead of wrapping.
    if (!word.trim() || width(line + word) <= max) {
      line += word
      continue
    }
    if (line) lines.push(line.trimEnd())
    while (word.length > 1 && width(word) > max) {
      let n = 1
      while (n < word.length - 1 && width(word.slice(0, n + 1)) <= max) n++
      lines.push(word.slice(0, n))
      word = word.slice(n)
    }
    line = word
  }
  return [...lines, line.trimEnd()]
}
