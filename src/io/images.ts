import type { FileEntry } from '../core/types'
import { bytesToBase64 } from './format'

const MAX_IMAGE_DIM = 4096
const SUPPORTED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'])

export function isImageFile(file: File): boolean {
  return SUPPORTED_MIMES.has(file.type) || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name)
}

function inferMime(file: File): string {
  if (SUPPORTED_MIMES.has(file.type)) return file.type
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.svg')) return 'image/svg+xml'
  return ''
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(new Error('Failed to read image data'))
    reader.readAsDataURL(blob)
  })
}

async function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to decode image'))
    img.src = src
  })
}

/** Reads an image file into a FileEntry, downscaling raster images larger than 4096 px. */
export async function readImage(file: File): Promise<FileEntry> {
  const mime = inferMime(file)
  if (!mime) throw new Error(`Unsupported image type: ${file.type || file.name}`)

  // SVGs stay vector and are always rendered via <img>/<image>, never inlined.
  if (mime === 'image/svg+xml') {
    const bytes = new Uint8Array(await file.arrayBuffer())
    return { name: file.name, mime, dataUrl: `data:image/svg+xml;base64,${bytesToBase64(bytes)}` }
  }

  let width = 0
  let height = 0
  let drawSource: CanvasImageSource | null = null
  let cleanup: (() => void) | null = null

  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(file)
    width = bmp.width
    height = bmp.height
    drawSource = bmp
    cleanup = () => bmp.close()
  } else {
    const url = URL.createObjectURL(file)
    const img = await loadImageElement(url)
    width = img.naturalWidth
    height = img.naturalHeight
    drawSource = img
    cleanup = () => URL.revokeObjectURL(url)
  }

  try {
    const maxSide = Math.max(width, height)
    if (maxSide <= MAX_IMAGE_DIM || !drawSource) {
      const dataUrl = await blobToDataUrl(file)
      return { name: file.name, mime, dataUrl }
    }

    const scale = MAX_IMAGE_DIM / maxSide
    const tw = Math.max(1, Math.round(width * scale))
    const th = Math.max(1, Math.round(height * scale))
    const outMime = mime === 'image/jpeg' || mime === 'image/webp' ? mime : 'image/png'

    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(tw, th)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas 2D context unavailable')
      ctx.drawImage(drawSource, 0, 0, tw, th)
      const blob = await canvas.convertToBlob({ type: outMime, quality: 0.92 })
      return { name: file.name, mime: outMime, dataUrl: await blobToDataUrl(blob) }
    }

    const canvas = document.createElement('canvas')
    canvas.width = tw
    canvas.height = th
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')
    ctx.drawImage(drawSource, 0, 0, tw, th)
    return { name: file.name, mime: outMime, dataUrl: canvas.toDataURL(outMime, 0.92) }
  } finally {
    cleanup?.()
  }
}

export async function getImageDimensions(entry: FileEntry): Promise<{ w: number; h: number }> {
  try {
    const img = await loadImageElement(entry.dataUrl)
    const w = img.naturalWidth || 240
    const h = img.naturalHeight || 240
    return { w, h }
  } catch {
    return { w: 240, h: 240 }
  }
}
