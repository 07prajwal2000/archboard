import { defaultStyle, newId } from '../core/store'
import { noteStyle } from '../core/commands'
import {
  FILE_VERSION,
  type ApiElement,
  type ArrowHead,
  type Binding,
  type Column,
  type Doc,
  type DrawElement,
  type Element,
  type Endpoint,
  type FileEntry,
  type FrameElement,
  type HttpMethod,
  type ImageElement,
  type LineElement,
  type NodeElement,
  type Point,
  type ShapeElement,
  type Style,
  type TableElement,
  type TextElement,
  type UiElement,
  type Viewport,
} from '../core/types'

/** Binary header: 4 magic bytes ("ARCH") + 1 version byte, then deflate-raw container. */
export const BINARY_MAGIC = new Uint8Array([0x41, 0x52, 0x43, 0x48])
export const BINARY_VERSION = 1

export const MAX_FILE_BYTES = 50 * 1024 * 1024
export const MAX_DECOMPRESSED_BYTES = 50 * 1024 * 1024
const MAX_ELEMENTS = 50_000
const MAX_FILES = 500
const MAX_POINTS = 50_000
const MAX_ROWS = 5_000
const MAX_PROPS = 500
const MAX_NAME_LEN = 256
const MAX_TEXT_LEN = 100_000
const MAX_ID_LEN = 128

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
])

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp|gif|svg\+xml))(?:;charset=[a-z0-9._-]+)?(?:;(base64))?,(.*)$/is
const ARROW_HEADS = new Set<ArrowHead>(['none', 'arrow', 'triangle', 'dot', 'diamond', 'one', 'many', 'zero-one', 'zero-many'])
const ROUTINGS = new Set<LineElement['routing']>(['straight', 'elbow', 'curve'])
const DASHES = new Set<Style['dash']>(['solid', 'dashed', 'dotted'])
const FONTS = new Set<Style['font']>(['sans', 'mono'])
const ALIGNS = new Set<Style['align']>(['left', 'center', 'right'])
const HTTP_METHODS = new Set<HttpMethod>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'WS'])
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const enc = new TextEncoder()
const dec = new TextDecoder()

export function isBinaryDoc(bytes: Uint8Array): boolean {
  if (bytes.byteLength < BINARY_MAGIC.byteLength + 1) return false
  for (let i = 0; i < BINARY_MAGIC.byteLength; i++) {
    if (bytes[i] !== BINARY_MAGIC[i]) return false
  }
  return true
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function fin(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function str(v: unknown, fallback: string, maxLen = MAX_TEXT_LEN): string {
  return typeof v === 'string' ? v.slice(0, maxLen) : fallback
}

function cleanName(v: unknown, fallback: string): string {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_NAME_LEN) : ''
  return s || fallback
}

function safeId(v: unknown): string {
  if (typeof v !== 'string') return ''
  const s = v.trim()
  if (!s || s.length > MAX_ID_LEN || FORBIDDEN_KEYS.has(s)) return ''
  return s
}

function safeColor(v: unknown, fallback: string): string {
  if (typeof v !== 'string') return fallback
  const s = v.trim()
  if (!s || s.length > 64) return fallback
  if (/[;<>]|url\s*\(|expression\s*\(/i.test(s)) return fallback
  return s
}

function safeStringMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!isRecord(v)) return out
  let count = 0
  for (const key of Object.keys(v)) {
    if (count >= MAX_PROPS) break
    if (FORBIDDEN_KEYS.has(key)) continue
    const val = v[key]
    if (typeof val === 'string') {
      out[key.slice(0, MAX_NAME_LEN)] = val.slice(0, 4096)
      count++
    }
  }
  return out
}

export function isAllowedDataUrl(dataUrl: string): boolean {
  const match = DATA_URL_RE.exec(dataUrl)
  if (!match) return false
  return ALLOWED_IMAGE_MIMES.has(match[1].toLowerCase())
}

function parseStyle(v: unknown, defaults: Style = defaultStyle): Style {
  const raw = isRecord(v) ? v : {}
  const dash = typeof raw.dash === 'string' && DASHES.has(raw.dash as Style['dash']) ? (raw.dash as Style['dash']) : defaults.dash
  const font = typeof raw.font === 'string' && FONTS.has(raw.font as Style['font']) ? (raw.font as Style['font']) : defaults.font
  const align = typeof raw.align === 'string' && ALIGNS.has(raw.align as Style['align']) ? (raw.align as Style['align']) : defaults.align
  return {
    stroke: safeColor(raw.stroke, defaults.stroke),
    fill: safeColor(raw.fill, defaults.fill),
    strokeWidth: clamp(fin(raw.strokeWidth, defaults.strokeWidth), 0, 32),
    dash,
    opacity: clamp(fin(raw.opacity, defaults.opacity), 0, 1),
    radius: clamp(fin(raw.radius, defaults.radius), 0, 512),
    fontSize: clamp(fin(raw.fontSize, defaults.fontSize), 6, 256),
    font,
    align,
  }
}

function parsePoint(v: unknown): Point | null {
  if (!Array.isArray(v) || v.length < 2) return null
  const x = v[0]
  const y = v[1]
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null
  return [x, y]
}

function parseBinding(v: unknown): Binding | null {
  if (!isRecord(v)) return null
  const elementId = safeId(v.elementId)
  if (!elementId) return null
  const pt = parsePoint(v.anchor)
  const anchor: Point = pt ? [clamp(pt[0], 0, 1), clamp(pt[1], 0, 1)] : [0.5, 0.5]
  const portId = safeId(v.portId)
  return portId ? { elementId, anchor, portId } : { elementId, anchor }
}

function parseArrowHead(v: unknown, fallback: ArrowHead): ArrowHead {
  return typeof v === 'string' && ARROW_HEADS.has(v as ArrowHead) ? (v as ArrowHead) : fallback
}

function parseColumns(v: unknown): Column[] {
  if (!Array.isArray(v)) return []
  const out: Column[] = []
  const seen = new Set<string>()
  for (const item of v) {
    if (out.length >= MAX_ROWS) break
    if (!isRecord(item)) continue
    let id = safeId(item.id)
    if (!id || seen.has(id)) id = newId()
    seen.add(id)
    out.push({
      id,
      name: str(item.name, '', MAX_NAME_LEN),
      dataType: str(item.dataType, 'text', MAX_NAME_LEN),
      pk: item.pk === true,
      fk: item.fk === true,
      unique: item.unique === true,
      nullable: item.nullable === true,
    })
  }
  return out
}

function parseEndpoints(v: unknown): Endpoint[] {
  if (!Array.isArray(v)) return []
  const out: Endpoint[] = []
  const seen = new Set<string>()
  for (const item of v) {
    if (out.length >= MAX_ROWS) break
    if (!isRecord(item)) continue
    let id = safeId(item.id)
    if (!id || seen.has(id)) id = newId()
    seen.add(id)
    const method = typeof item.method === 'string' && HTTP_METHODS.has(item.method as HttpMethod)
      ? (item.method as HttpMethod)
      : 'GET'
    out.push({
      id,
      method,
      path: str(item.path, '/', 2048),
      summary: str(item.summary, '', 1024),
      request: str(item.request, '', 16_384),
      response: str(item.response, '', 16_384),
    })
  }
  return out
}

function parseIconId(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim().slice(0, MAX_NAME_LEN)
  if (!s) return null
  // Disallow raw URLs/schemes so icons never trigger remote loads or script execution.
  if (!/^(lucide|si|file):[a-zA-Z0-9._-]+$/.test(s)) return null
  return s
}

function parseElement(raw: unknown, usedIds: Set<string>, files: Record<string, FileEntry>): Element | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') return null
  let id = safeId(raw.id)
  if (!id || usedIds.has(id)) id = newId()
  usedIds.add(id)

  const base = {
    id,
    x: fin(raw.x, 0),
    y: fin(raw.y, 0),
    w: Math.max(0, fin(raw.w, 0)),
    h: Math.max(0, fin(raw.h, 0)),
    style: parseStyle(raw.style, raw.type === 'note' ? noteStyle : defaultStyle),
    angle: fin(raw.angle, 0),
    groupIds: Array.isArray(raw.groupIds)
      ? raw.groupIds.map(safeId).filter(Boolean).slice(0, 32)
      : [],
    locked: raw.locked === true,
    frameId: safeId(raw.frameId) || null,
  }

  switch (raw.type) {
    case 'rect':
    case 'ellipse':
    case 'diamond':
    case 'note': {
      const el: ShapeElement = { ...base, type: raw.type, text: str(raw.text, '') }
      return el
    }
    case 'text': {
      const el: TextElement = { ...base, type: 'text', text: str(raw.text, ''), autoWidth: raw.autoWidth !== false }
      return el
    }
    case 'draw': {
      const points: Point[] = []
      const pressures: number[] = []
      const rawPts = Array.isArray(raw.points) ? raw.points : []
      const rawPres = Array.isArray(raw.pressures) ? raw.pressures : []
      for (let i = 0; i < rawPts.length && points.length < MAX_POINTS; i++) {
        const p = parsePoint(rawPts[i])
        if (!p) continue
        points.push(p)
        pressures.push(clamp(fin(rawPres[i], 0.5), 0, 1))
      }
      const el: DrawElement = { ...base, type: 'draw', points, pressures }
      return el
    }
    case 'image': {
      const rawFileId = safeId(raw.fileId)
      const fileId = rawFileId && Object.hasOwn(files, rawFileId) ? rawFileId : ''
      const el: ImageElement = { ...base, type: 'image', fileId }
      if (typeof raw.mermaid === 'string') el.mermaid = raw.mermaid.slice(0, 50_000)
      return el
    }
    case 'frame': {
      const el: FrameElement = { ...base, type: 'frame', name: cleanName(raw.name, 'Frame') }
      return el
    }
    case 'line':
    case 'arrow': {
      const points: Point[] = []
      if (Array.isArray(raw.points)) {
        for (const p of raw.points) {
          if (points.length >= MAX_POINTS) break
          const parsed = parsePoint(p)
          if (parsed) points.push(parsed)
        }
      }
      if (points.length < 2) {
        points.length = 0
        points.push([0, 0], [120, 0])
      }
      const defaultRouting: LineElement['routing'] = raw.type === 'arrow' ? 'elbow' : 'straight'
      const routing = typeof raw.routing === 'string' && ROUTINGS.has(raw.routing as LineElement['routing'])
        ? (raw.routing as LineElement['routing'])
        : defaultRouting
      const el: LineElement = {
        ...base,
        type: raw.type,
        points,
        routing,
        start: parseBinding(raw.start),
        end: parseBinding(raw.end),
        startHead: parseArrowHead(raw.startHead, 'none'),
        endHead: parseArrowHead(raw.endHead, raw.type === 'arrow' ? 'arrow' : 'none'),
        text: str(raw.text, ''),
      }
      return el
    }
    case 'node': {
      const el: NodeElement = {
        ...base,
        type: 'node',
        kind: cleanName(raw.kind, 'service'),
        text: str(raw.text, ''),
        subtitle: str(raw.subtitle, '', 512),
        icon: parseIconId(raw.icon),
        props: safeStringMap(raw.props),
      }
      return el
    }
    case 'table': {
      const el: TableElement = {
        ...base,
        type: 'table',
        name: cleanName(raw.name, 'table'),
        columns: parseColumns(raw.columns),
      }
      return el
    }
    case 'api': {
      const el: ApiElement = {
        ...base,
        type: 'api',
        name: cleanName(raw.name, 'API'),
        baseUrl: str(raw.baseUrl, '/api', 2048),
        endpoints: parseEndpoints(raw.endpoints),
      }
      return el
    }
    case 'ui': {
      const el: UiElement = {
        ...base,
        type: 'ui',
        kind: cleanName(raw.kind, 'button'),
        text: str(raw.text, ''),
        props: safeStringMap(raw.props),
      }
      return el
    }
    default:
      return null
  }
}

function parseFiles(raw: unknown): Record<string, FileEntry> {
  const out: Record<string, FileEntry> = {}
  if (!isRecord(raw)) return out
  let count = 0
  for (const key of Object.keys(raw)) {
    if (count >= MAX_FILES) break
    const id = safeId(key)
    if (!id) continue
    const entry = raw[key]
    if (!isRecord(entry) || typeof entry.dataUrl !== 'string') continue
    const match = DATA_URL_RE.exec(entry.dataUrl)
    if (!match) continue
    const mime = match[1].toLowerCase()
    if (!ALLOWED_IMAGE_MIMES.has(mime)) continue
    out[id] = {
      name: cleanName(entry.name, 'image'),
      mime,
      dataUrl: entry.dataUrl,
    }
    count++
  }
  return out
}

function parseViewport(raw: unknown): Viewport {
  if (!isRecord(raw)) return { x: 0, y: 0, zoom: 1 }
  return {
    x: fin(raw.x, 0),
    y: fin(raw.y, 0),
    zoom: clamp(fin(raw.zoom, 1), 0.05, 16),
  }
}

/** Single hook for future schema migrations before validation. */
function migrateDoc(raw: Record<string, unknown>, version: number): Record<string, unknown> {
  if (!Number.isInteger(version) || version < 1) {
    throw new Error(`Invalid document version: ${String(raw.version)}`)
  }
  if (version > FILE_VERSION) {
    throw new Error(`Unsupported document version ${version} (this app supports up to v${FILE_VERSION})`)
  }
  let current = raw
  let v = version
  while (v < FILE_VERSION) {
    switch (v) {
      default:
        throw new Error(`No migration path from version ${v} to ${FILE_VERSION}`)
    }
  }
  return current
}

/** Validates and normalizes an untrusted JSON value into a safe Doc. */
export function parseDoc(input: unknown): Doc {
  if (!isRecord(input)) {
    throw new Error('Invalid file: expected a JSON object')
  }
  const version = input.version === undefined ? FILE_VERSION : input.version
  if (typeof version !== 'number') {
    throw new Error('Invalid file: document version must be a number')
  }
  const migrated = migrateDoc(input, version)
  if (!Array.isArray(migrated.elements)) {
    throw new Error('Invalid file: missing elements array')
  }

  const files = parseFiles(migrated.files)
  const usedIds = new Set<string>()
  const elements: Element[] = []
  for (const item of migrated.elements) {
    if (elements.length >= MAX_ELEMENTS) break
    const el = parseElement(item, usedIds, files)
    if (el) elements.push(el)
  }

  // Drop dangling frame and binding references left behind by dropped/unknown elements.
  const frameIds = new Set(elements.filter((e) => e.type === 'frame').map((e) => e.id))
  const allIds = new Set(elements.map((e) => e.id))
  const cleaned = elements.map((el) => {
    let next = el
    if (next.frameId && !frameIds.has(next.frameId)) {
      next = { ...next, frameId: null }
    }
    if (next.type === 'line' || next.type === 'arrow') {
      const start = next.start && allIds.has(next.start.elementId) ? next.start : null
      const end = next.end && allIds.has(next.end.elementId) ? next.end : null
      if (start !== next.start || end !== next.end) {
        next = { ...next, start, end }
      }
    }
    return next
  })

  const now = Date.now()
  const createdAt = typeof migrated.createdAt === 'number' && Number.isFinite(migrated.createdAt) && migrated.createdAt > 0
    ? migrated.createdAt
    : now
  const updatedAt = typeof migrated.updatedAt === 'number' && Number.isFinite(migrated.updatedAt) && migrated.updatedAt > 0
    ? migrated.updatedAt
    : createdAt

  return {
    version: FILE_VERSION,
    id: safeId(migrated.id) || newId(),
    name: cleanName(migrated.name, 'Untitled'),
    createdAt,
    updatedAt,
    elements: cleaned,
    files,
    viewport: parseViewport(migrated.viewport),
  }
}

export function serializeJson(doc: Doc): string {
  return JSON.stringify(doc, null, 2)
}

export function parseFileText(text: string): Doc {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('Malformed JSON file')
  }
  return parseDoc(raw)
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ''))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunk)))
  }
  return btoa(parts.join(''))
}

function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const match = DATA_URL_RE.exec(dataUrl)
  if (!match) return null
  const mime = match[1].toLowerCase()
  if (!ALLOWED_IMAGE_MIMES.has(mime)) return null
  const isBase64 = Boolean(match[2])
  const payload = match[3]
  try {
    const bytes = isBase64 ? base64ToBytes(payload) : enc.encode(decodeURIComponent(payload))
    return { mime, bytes }
  } catch {
    return null
  }
}

function bytesToDataUrl(mime: string, bytes: Uint8Array): string {
  return `data:${mime};base64,${bytesToBase64(bytes)}`
}

async function compressDeflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data.slice()]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function decompressDeflateRaw(data: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw new Error(`Decompressed file exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024)} MB)`)
      }
      chunks.push(value)
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('maximum allowed size')) throw err
    throw new Error('Malformed or corrupted binary file')
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.byteLength
  }
  return out
}

function writeU32(view: DataView, offset: number, val: number): number {
  view.setUint32(offset, val, true)
  return offset + 4
}

function readU32(view: DataView, offset: number, end: number): [number, number] {
  if (offset + 4 > end) throw new Error('Truncated binary file')
  return [view.getUint32(offset, true), offset + 4]
}

/**
 * Encodes a Doc as `.archb`:
 * [4 magic bytes][1 version byte][deflate-raw(jsonLen + jsonBytes + fileCount + (id, mime, rawBytes)*)]
 */
export async function encodeBinary(doc: Doc): Promise<Uint8Array> {
  const strippedFiles: Record<string, FileEntry> = {}
  const rawEntries: { id: Uint8Array; mime: Uint8Array; bytes: Uint8Array }[] = []

  for (const [id, entry] of Object.entries(doc.files)) {
    const decoded = dataUrlToBytes(entry.dataUrl)
    if (!decoded) continue
    strippedFiles[id] = { name: entry.name, mime: decoded.mime, dataUrl: '' }
    rawEntries.push({ id: enc.encode(id), mime: enc.encode(decoded.mime), bytes: decoded.bytes })
  }

  const jsonBytes = enc.encode(JSON.stringify({ ...doc, version: FILE_VERSION, files: strippedFiles }))
  let containerSize = 4 + jsonBytes.byteLength + 4
  for (const e of rawEntries) {
    containerSize += 4 + e.id.byteLength + 4 + e.mime.byteLength + 4 + e.bytes.byteLength
  }

  const container = new Uint8Array(containerSize)
  const view = new DataView(container.buffer)
  let off = 0
  off = writeU32(view, off, jsonBytes.byteLength)
  container.set(jsonBytes, off)
  off += jsonBytes.byteLength
  off = writeU32(view, off, rawEntries.length)
  for (const e of rawEntries) {
    off = writeU32(view, off, e.id.byteLength)
    container.set(e.id, off)
    off += e.id.byteLength
    off = writeU32(view, off, e.mime.byteLength)
    container.set(e.mime, off)
    off += e.mime.byteLength
    off = writeU32(view, off, e.bytes.byteLength)
    container.set(e.bytes, off)
    off += e.bytes.byteLength
  }

  const compressed = await compressDeflateRaw(container)
  const out = new Uint8Array(BINARY_MAGIC.byteLength + 1 + compressed.byteLength)
  out.set(BINARY_MAGIC, 0)
  out[BINARY_MAGIC.byteLength] = BINARY_VERSION
  out.set(compressed, BINARY_MAGIC.byteLength + 1)
  return out
}

export async function decodeBinary(bytes: Uint8Array): Promise<Doc> {
  if (!isBinaryDoc(bytes)) throw new Error('Invalid binary file header')
  if (bytes.byteLength > MAX_FILE_BYTES) {
    throw new Error(`File exceeds maximum allowed size (${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB)`)
  }
  const version = bytes[BINARY_MAGIC.byteLength]
  if (version !== BINARY_VERSION) {
    throw new Error(`Unsupported binary format version ${version}`)
  }

  const container = await decompressDeflateRaw(bytes.subarray(BINARY_MAGIC.byteLength + 1), MAX_DECOMPRESSED_BYTES)
  const view = new DataView(container.buffer, container.byteOffset, container.byteLength)
  const end = container.byteLength
  let off = 0
  let jsonLen: number
  ;[jsonLen, off] = readU32(view, off, end)
  if (off + jsonLen > end) throw new Error('Truncated binary JSON payload')

  let raw: unknown
  try {
    raw = JSON.parse(dec.decode(container.subarray(off, off + jsonLen)))
  } catch {
    throw new Error('Malformed JSON inside binary file')
  }
  if (!isRecord(raw)) throw new Error('Invalid binary file payload')
  off += jsonLen

  let fileCount: number
  ;[fileCount, off] = readU32(view, off, end)
  if (fileCount > MAX_FILES) throw new Error(`Too many embedded files (${fileCount})`)

  const metaFiles = isRecord(raw.files) ? raw.files : {}
  const hydratedFiles: Record<string, FileEntry> = {}

  for (let i = 0; i < fileCount; i++) {
    let idLen: number
    ;[idLen, off] = readU32(view, off, end)
    if (off + idLen > end) throw new Error('Truncated file entry id')
    const id = safeId(dec.decode(container.subarray(off, off + idLen)))
    off += idLen

    let mimeLen: number
    ;[mimeLen, off] = readU32(view, off, end)
    if (off + mimeLen > end) throw new Error('Truncated file entry mime')
    const mime = dec.decode(container.subarray(off, off + mimeLen)).toLowerCase()
    off += mimeLen

    let dataLen: number
    ;[dataLen, off] = readU32(view, off, end)
    if (off + dataLen > end) throw new Error('Truncated file entry data')
    const payload = container.subarray(off, off + dataLen)
    off += dataLen

    if (!id || !ALLOWED_IMAGE_MIMES.has(mime)) continue
    const meta = metaFiles[id]
    const name = isRecord(meta) ? cleanName(meta.name, 'image') : 'image'
    hydratedFiles[id] = { name, mime, dataUrl: bytesToDataUrl(mime, payload) }
  }

  return parseDoc({ ...raw, files: hydratedFiles })
}

/** Detects format by content (magic bytes), never by file extension. */
export async function parseFileBytes(bytes: Uint8Array): Promise<Doc> {
  if (bytes.byteLength > MAX_FILE_BYTES) {
    throw new Error(`File exceeds maximum allowed size (${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB)`)
  }
  if (isBinaryDoc(bytes)) return decodeBinary(bytes)
  return parseFileText(dec.decode(bytes))
}
