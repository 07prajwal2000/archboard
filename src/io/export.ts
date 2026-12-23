import { boundsOf, toSvg } from '../canvas'
import { useStore } from '../core/store'
import type { Doc, Element } from '../core/types'
import { encodeBinary, serializeJson } from './format'
import { filenameForFormat, type FileFormat } from './fs'

export type ImageFormat = 'png' | 'jpg' | 'svg'
export type ImageScale = 1 | 2 | 3

export const DEFAULT_IMAGE_SCALE: ImageScale = 3
export const JPG_QUALITY = 0.95
export const MAX_CANVAS_SIDE = 16_384
export const MAX_CANVAS_AREA = 100_000_000

const THEME_BG: Record<'light' | 'dark', string> = {
  light: '#fafafa',
  dark: '#121316',
}

function notify(message: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('archboard:notice', { detail: { message } }))
  }
}

function safeFilename(name: string, ext: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
  return `${cleaned || 'archboard'}${ext}`
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function selectedOrAll(): { elements: Element[]; name: string; theme: 'light' | 'dark'; isSelection: boolean } {
  const { doc, selection, theme } = useStore.getState()
  if (selection.length > 0) {
    const picked = new Set(selection)
    const els = doc.elements.filter((e) => picked.has(e.id))
    if (els.length > 0) return { elements: els, name: doc.name, theme, isSelection: true }
  }
  return { elements: doc.elements, name: doc.name, theme, isSelection: false }
}

function parseSvgSize(svg: string, els: Element[]): { w: number; h: number } {
  const wMatch = /<svg[^>]*\bwidth="([\d.]+)"/.exec(svg)
  const hMatch = /<svg[^>]*\bheight="([\d.]+)"/.exec(svg)
  if (wMatch && hMatch) {
    const w = Number(wMatch[1])
    const h = Number(hMatch[1])
    if (w > 0 && h > 0) return { w, h }
  }
  const vbMatch = /<svg[^>]*\bviewBox="([^"]+)"/.exec(svg)
  if (vbMatch) {
    const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) return { w: parts[2], h: parts[3] }
  }
  const b = boundsOf(els)
  return { w: Math.max(1, b.w + 48), h: Math.max(1, b.h + 48) }
}

/**
 * Computes the largest target raster size <= requestedScale that stays within browser canvas limits.
 * Never returns zero dimensions.
 */
export function computeSafeRasterSize(
  w: number,
  h: number,
  requestedScale: ImageScale,
  limits: { maxSide?: number; maxArea?: number } = {},
): { targetW: number; targetH: number; effectiveScale: number; clamped: boolean } {
  const maxSide = limits.maxSide ?? MAX_CANVAS_SIDE
  const maxArea = limits.maxArea ?? MAX_CANVAS_AREA
  const safeW = Math.max(1, w)
  const safeH = Math.max(1, h)
  const maxScaleSide = Math.min(maxSide / safeW, maxSide / safeH)
  const maxScaleArea = Math.sqrt(maxArea / (safeW * safeH))
  const effectiveScale = Math.min(requestedScale, maxScaleSide, maxScaleArea)
  const clamped = effectiveScale < requestedScale - 1e-6
  const targetW = Math.max(1, Math.round(safeW * effectiveScale))
  const targetH = Math.max(1, Math.round(safeH * effectiveScale))
  return { targetW, targetH, effectiveScale, clamped }
}

/** Rewrites the root <svg> width/height so browsers rasterize vector paths natively at target resolution. */
export function scaleSvgDimensions(svg: string, targetW: number, targetH: number): string {
  return svg.replace(/<svg\b([^>]*)>/, (_match, attrs: string) => {
    let next = attrs
    if (/\bwidth="[^"]*"/.test(next)) next = next.replace(/\bwidth="[^"]*"/, `width="${targetW}"`)
    else next += ` width="${targetW}"`
    if (/\bheight="[^"]*"/.test(next)) next = next.replace(/\bheight="[^"]*"/, `height="${targetH}"`)
    else next += ` height="${targetH}"`
    return `<svg${next}>`
  })
}

export function supportsClipboardMime(mime: string): boolean {
  if (typeof ClipboardItem === 'undefined') return false
  if (typeof ClipboardItem.supports === 'function') {
    try {
      return ClipboardItem.supports(mime)
    } catch {
      return false
    }
  }
  return mime === 'image/png' || mime === 'text/plain'
}

export async function saveDocAsDownload(doc: Doc, format: FileFormat): Promise<void> {
  if (format === 'binary') {
    const bytes = await encodeBinary(doc)
    downloadBlob(new Blob([bytes.slice()], { type: 'application/octet-stream' }), filenameForFormat(doc.name, 'binary'))
  } else {
    downloadBlob(new Blob([serializeJson(doc)], { type: 'application/json' }), filenameForFormat(doc.name, 'json'))
  }
}

export function exportSvgString(): string {
  const { elements, theme } = selectedOrAll()
  return toSvg(elements, { padding: 24, background: true, theme })
}

function rasterFilename(name: string, format: 'png' | 'jpg', scale: number): string {
  const rounded = Number.isInteger(scale) ? String(scale) : scale.toFixed(1)
  const suffix = rounded === '1' ? `.${format}` : `@${rounded}x.${format}`
  return safeFilename(name, suffix)
}

export async function renderRasterBlob(
  format: 'png' | 'jpg',
  scale: ImageScale = DEFAULT_IMAGE_SCALE,
): Promise<{ blob: Blob; targetW: number; targetH: number; effectiveScale: number; clamped: boolean; name: string }> {
  const { elements, name, theme } = selectedOrAll()
  const svg = toSvg(elements, { padding: 24, background: true, theme })
  if (!svg) throw new Error('Nothing to export')

  const { w, h } = parseSvgSize(svg, elements)
  const { targetW, targetH, effectiveScale, clamped } = computeSafeRasterSize(w, h, scale)
  if (clamped) {
    const shown = effectiveScale >= 1 ? effectiveScale.toFixed(2).replace(/\.?0+$/, '') : effectiveScale.toFixed(2)
    notify(`Canvas is very large; rendered at ${shown}x (${targetW}×${targetH} px) instead of ${scale}x to fit browser limits.`)
  }

  // Rasterize the SVG directly at targetW x targetH so edges and text stay sharp.
  const scaledSvg = scaleSvgDimensions(svg, targetW, targetH)
  const svgUrl = URL.createObjectURL(new Blob([scaledSvg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error(`Failed to render SVG to ${format.toUpperCase()}`))
      el.src = svgUrl
    })
    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')
    if (format === 'jpg') {
      ctx.fillStyle = THEME_BG[theme]
      ctx.fillRect(0, 0, targetW, targetH)
    }
    ctx.drawImage(img, 0, 0, targetW, targetH)
    const mime = format === 'jpg' ? 'image/jpeg' : 'image/png'
    const quality = format === 'jpg' ? JPG_QUALITY : undefined
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality))
    if (!blob || blob.size === 0) throw new Error(`Failed to encode ${format.toUpperCase()} image`)
    return { blob, targetW, targetH, effectiveScale, clamped, name }
  } finally {
    URL.revokeObjectURL(svgUrl)
  }
}

export async function exportAs(format: ImageFormat, scale: ImageScale = DEFAULT_IMAGE_SCALE): Promise<void> {
  const { elements, name } = selectedOrAll()
  if (!elements.length) {
    notify('Nothing to export.')
    return
  }
  try {
    if (format === 'svg') {
      const svg = exportSvgString()
      if (!svg) {
        notify('Nothing to export.')
        return
      }
      downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), safeFilename(name, '.svg'))
      notify('Exported SVG.')
      return
    }
    const { blob, effectiveScale } = await renderRasterBlob(format, scale)
    downloadBlob(blob, rasterFilename(name, format, effectiveScale))
    notify(`Exported ${format.toUpperCase()}.`)
  } catch (err) {
    const msg = err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()}.`
    notify(msg)
    throw err
  }
}

/**
 * Copies selection (or full canvas) to the clipboard.
 * Passes Blob promises synchronously to ClipboardItem so Safari and slow renders keep gesture permission.
 * Falls back to downloading JPG when the browser rejects image/jpeg on the clipboard.
 */
export async function copyAs(
  format: ImageFormat,
  scale: ImageScale = DEFAULT_IMAGE_SCALE,
): Promise<'copied' | 'downloaded'> {
  const { elements, name, isSelection } = selectedOrAll()
  if (!elements.length) {
    const msg = 'Nothing to copy.'
    notify(msg)
    throw new Error(msg)
  }
  const target = isSelection ? 'selection' : 'canvas'

  const canWriteClipboard =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.clipboard) &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'

  if (format === 'svg') {
    const svg = exportSvgString()
    if (!svg) {
      const msg = 'Nothing to copy.'
      notify(msg)
      throw new Error(msg)
    }
    if (!canWriteClipboard) {
      downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), safeFilename(name, '.svg'))
      notify('Clipboard is unavailable; downloaded SVG instead.')
      return 'downloaded'
    }
    const entries: Record<string, Blob> = {
      'text/plain': new Blob([svg], { type: 'text/plain;charset=utf-8' }),
    }
    if (supportsClipboardMime('image/svg+xml')) {
      entries['image/svg+xml'] = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    }
    try {
      await navigator.clipboard.write([new ClipboardItem(entries)])
      notify(`Copied ${target} as SVG.`)
      return 'copied'
    } catch (err) {
      const msg = err instanceof Error ? `Copy failed: ${err.message}` : 'Copy failed.'
      notify(msg)
      throw err
    }
  }

  if (format === 'jpg' && (!canWriteClipboard || !supportsClipboardMime('image/jpeg'))) {
    try {
      const { blob, effectiveScale } = await renderRasterBlob('jpg', scale)
      const file = rasterFilename(name, 'jpg', effectiveScale)
      downloadBlob(blob, file)
      notify(`JPG clipboard copy is not supported in this browser; downloaded ${file} instead.`)
      return 'downloaded'
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to export JPG.'
      notify(msg)
      throw err
    }
  }

  if (!canWriteClipboard) {
    try {
      const { blob, effectiveScale } = await renderRasterBlob(format, scale)
      const file = rasterFilename(name, format, effectiveScale)
      downloadBlob(blob, file)
      notify(`Clipboard image copy is unavailable; downloaded ${file} instead.`)
      return 'downloaded'
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()}.`
      notify(msg)
      throw err
    }
  }

  // Call clipboard.write synchronously with a Blob promise so user-gesture activation is preserved.
  const mime = format === 'jpg' ? 'image/jpeg' : 'image/png'
  const blobPromise = renderRasterBlob(format, scale).then((r) => r.blob)
  try {
    await navigator.clipboard.write([new ClipboardItem({ [mime]: blobPromise })])
    notify(`Copied ${target} as ${format.toUpperCase()}.`)
    return 'copied'
  } catch (err) {
    const msg = err instanceof Error ? `Copy failed: ${err.message}` : 'Copy failed.'
    notify(msg)
    throw err
  }
}

export function pickFiles(onFiles?: (files: File[]) => void | Promise<void>) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.archboard.json,.archb,.json,image/*'
  input.multiple = true
  input.onchange = () => {
    const list = input.files ? Array.from(input.files) : []
    if (list.length && onFiles) void onFiles(list)
  }
  input.click()
}
