import { beforeEach, describe, expect, test } from 'vitest'
import { addElements, byId, connect, elements } from '../core/commands'
import { emptyDoc, loadDoc, useStore } from '../core/store'
import type { Doc, ImageElement, LineElement, NodeElement } from '../core/types'
import { agentTools, callAgentTool, initAgent } from './agent'
import {
  BINARY_MAGIC,
  BINARY_VERSION,
  bytesToBase64,
  decodeBinary,
  encodeBinary,
  isAllowedDataUrl,
  isBinaryDoc,
  parseDoc,
  parseFileBytes,
  parseFileText,
  serializeJson,
} from './format'
import { convertGithubUrl, fetchDocFromUrl } from './url'

const PNG_1PX_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
])
const PNG_DATA_URL = `data:image/png;base64,${bytesToBase64(PNG_1PX_BYTES)}`
const SVG_DATA_URL = `data:image/svg+xml;base64,${bytesToBase64(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'))}`

function makeSampleDoc(): Doc {
  loadDoc(emptyDoc('Architecture'))
  const [n1, n2, imgEl] = addElements([
    { type: 'node', x: 10, y: 20, w: 180, h: 64, kind: 'service', text: 'API', subtitle: 'REST', icon: 'lucide:server', props: { lang: 'ts' } },
    { type: 'node', x: 320, y: 20, w: 180, h: 64, kind: 'db', text: 'Postgres', icon: 'si:postgresql', props: {} },
    { type: 'image', x: 10, y: 120, w: 100, h: 100, fileId: 'img1' },
  ])
  connect(n1, n2, { text: 'SQL' })
  const doc = useStore.getState().doc
  return {
    ...doc,
    viewport: { x: 42, y: -15, zoom: 1.5 },
    files: {
      img1: { name: 'pixel.png', mime: 'image/png', dataUrl: PNG_DATA_URL },
      svg1: { name: 'logo.svg', mime: 'image/svg+xml', dataUrl: SVG_DATA_URL },
    },
    elements: doc.elements.map((e) => (e.id === imgEl ? ({ ...e, fileId: 'img1' } as ImageElement) : e)),
  }
}

beforeEach(() => loadDoc(emptyDoc()))

describe('format round trips', () => {
  test('JSON round trip preserves elements, viewport, and embedded images', async () => {
    const doc = makeSampleDoc()
    const json = serializeJson(doc)
    const fromText = parseFileText(json)
    const fromBytes = await parseFileBytes(new TextEncoder().encode(json))
    expect(fromText).toEqual(doc)
    expect(fromBytes).toEqual(doc)
  })

  test('binary .archb round trip preserves elements, viewport, and raw image bytes', async () => {
    const doc = makeSampleDoc()
    const bytes = await encodeBinary(doc)

    expect(isBinaryDoc(bytes)).toBe(true)
    expect(bytes.subarray(0, 4)).toEqual(BINARY_MAGIC)
    expect(bytes[4]).toBe(BINARY_VERSION)

    const decoded = await decodeBinary(bytes)
    expect(decoded).toEqual(doc)

    const viaDetect = await parseFileBytes(bytes)
    expect(viaDetect).toEqual(doc)

    // Decompressed payload must store raw binary bytes, not base64 strings.
    const rawStream = new Blob([bytes.slice(5)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    const inflated = new Uint8Array(await new Response(rawStream).arrayBuffer())
    const textView = new TextDecoder().decode(inflated)
    expect(textView).not.toContain(bytesToBase64(PNG_1PX_BYTES))
  })
})

describe('parseDoc hardening against hostile and malformed input', () => {
  test('rejects invalid JSON, non-objects, missing elements, and unsupported versions', () => {
    expect(() => parseFileText('{not json')).toThrow(/Malformed JSON/)
    expect(() => parseDoc(null)).toThrow(/JSON object/)
    expect(() => parseDoc([])).toThrow(/JSON object/)
    expect(() => parseDoc({ version: 1 })).toThrow(/elements/)
    expect(() => parseDoc({ version: 99, elements: [] })).toThrow(/Unsupported document version/)
    expect(() => parseDoc({ version: 0, elements: [] })).toThrow(/Invalid document version/)
    expect(() => parseDoc({ version: '1', elements: [] })).toThrow(/must be a number/)
  })

  test('drops unknown element types and cleans dangling bindings and frameIds', () => {
    const doc = parseDoc({
      version: 1,
      name: 'Dirty\n\u0000Doc',
      elements: [
        { id: 'evil', type: 'script', text: 'alert(1)' },
        { id: 'f1', type: 'frame', name: 'F' },
        { id: 'a', type: 'node', x: 0, y: 0, w: -50, h: Number.NaN, frameId: 'missing-frame', icon: 'https://evil.test/x.svg' },
        {
          id: 'l1',
          type: 'arrow',
          start: { elementId: 'evil', anchor: [5, -2] },
          end: { elementId: 'a', anchor: [0.5, 0.5] },
          points: [[0, 0]],
        },
      ],
      viewport: { x: Number.POSITIVE_INFINITY, y: 10, zoom: 999 },
    })

    expect(doc.name).toBe('DirtyDoc')
    expect(doc.elements.map((e) => e.id)).toEqual(['f1', 'a', 'l1'])
    const node = doc.elements[1] as NodeElement
    expect(node.w).toBe(0)
    expect(node.h).toBe(0)
    expect(node.frameId).toBeNull()
    expect(node.icon).toBeNull()
    const arrow = doc.elements[2] as LineElement
    expect(arrow.start).toBeNull()
    expect(arrow.end?.elementId).toBe('a')
    expect(arrow.points.length).toBe(2)
    expect(doc.viewport).toEqual({ x: 0, y: 10, zoom: 16 })
  })

  test('filters unsafe data URLs, CSS colors, and prototype pollution keys', () => {
    expect(isAllowedDataUrl(PNG_DATA_URL)).toBe(true)
    expect(isAllowedDataUrl(SVG_DATA_URL)).toBe(true)
    expect(isAllowedDataUrl('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(isAllowedDataUrl('javascript:alert(1)')).toBe(false)
    expect(isAllowedDataUrl('https://example.com/a.png')).toBe(false)

    const raw = JSON.parse(`{
      "version": 1,
      "files": {
        "ok": { "name": "ok.png", "mime": "image/png", "dataUrl": "${PNG_DATA_URL}" },
        "badHtml": { "name": "x.html", "mime": "image/png", "dataUrl": "data:text/html;base64,PHNjcmlwdD4=" },
        "badJs": { "name": "x.png", "mime": "image/png", "dataUrl": "javascript:alert(1)" }
      },
      "elements": [
        {
          "id": "n1",
          "type": "node",
          "style": { "stroke": "url(https://evil.test)", "fill": "red;background:url(x)", "opacity": 5 },
          "props": { "safe": "yes", "__proto__": { "polluted": true }, "constructor": "bad" }
        },
        { "id": "i1", "type": "image", "fileId": "badHtml" }
      ]
    }`)

    const doc = parseDoc(raw)
    expect(Object.keys(doc.files)).toEqual(['ok'])
    const node = doc.elements[0] as NodeElement
    expect(node.style.stroke).toBe('auto')
    expect(node.style.fill).toBe('none')
    expect(node.style.opacity).toBe(1)
    expect(node.props).toEqual({ safe: 'yes' })
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect((doc.elements[1] as ImageElement).fileId).toBe('')
  })

  test('rejects corrupted and truncated binary payloads', async () => {
    const bad = new Uint8Array([...BINARY_MAGIC, BINARY_VERSION, 0xff, 0xff, 0xff])
    await expect(decodeBinary(bad)).rejects.toThrow(/Malformed|corrupted/)
    const wrongVersion = new Uint8Array([...BINARY_MAGIC, 99, 0x00])
    await expect(decodeBinary(wrongVersion)).rejects.toThrow(/Unsupported binary format version/)
  })
})

describe('GitHub URL conversion', () => {
  test('converts github.com blob and raw links to raw.githubusercontent.com', () => {
    expect(convertGithubUrl('https://github.com/acme/repo/blob/main/docs/arch.archboard.json'))
      .toBe('https://raw.githubusercontent.com/acme/repo/main/docs/arch.archboard.json')
    expect(convertGithubUrl('https://github.com/acme/repo/blob/refs/heads/main/a.archb?plain=1#L1'))
      .toBe('https://raw.githubusercontent.com/acme/repo/refs/heads/main/a.archb')
    expect(convertGithubUrl('https://github.com/acme/repo/raw/v1.0/a.archb'))
      .toBe('https://raw.githubusercontent.com/acme/repo/v1.0/a.archb')
    expect(convertGithubUrl('https://example.com/diagram.archb'))
      .toBe('https://example.com/diagram.archb')
  })

  test('rejects non-https and invalid URLs', () => {
    expect(() => convertGithubUrl('http://github.com/a/b/blob/main/c.archb')).toThrow(/https:\/\//)
    expect(() => convertGithubUrl('javascript:alert(1)')).toThrow(/https:\/\//)
    expect(() => convertGithubUrl('not a url')).toThrow(/Invalid URL/)
  })

  test('fetchDocFromUrl reports 404, CORS, oversize, and malformed errors clearly', async () => {
    const origFetch = globalThis.fetch
    try {
      globalThis.fetch = async () => new Response('missing', { status: 404 })
      await expect(fetchDocFromUrl('https://example.com/a.archb')).rejects.toThrow(/404/)

      globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
      await expect(fetchDocFromUrl('https://example.com/a.archb')).rejects.toThrow(/CORS|network/i)

      globalThis.fetch = async () => new Response('', {
        status: 200,
        headers: { 'content-length': String(100 * 1024 * 1024) },
      })
      await expect(fetchDocFromUrl('https://example.com/a.archb')).rejects.toThrow(/too large/)

      globalThis.fetch = async () => new Response('not json', { status: 200 })
      await expect(fetchDocFromUrl('https://example.com/a.archb')).rejects.toThrow(/Malformed/)
    } finally {
      globalThis.fetch = origFetch
    }
  })
})

describe('agent tools', () => {
  test('validates arguments and executes single-undo-step mutations', () => {
    expect(() => callAgentTool('nope')).toThrow(/Unknown tool/)
    expect(() => callAgentTool('connect', { fromId: 'a' })).toThrow(/toId: required/)
    expect(() => callAgentTool('auto_layout', { direction: 'DIAG' })).toThrow(/expected one of/)
    expect(() => callAgentTool('describe_document', { extra: 1 })).toThrow(/unknown property/)

    const added = callAgentTool('add_elements', {
      elements: [
        { type: 'node', text: 'A', x: 0, y: 0, w: 120, h: 60 },
        { type: 'node', text: 'B', x: 0, y: 0, w: 120, h: 60 },
      ],
    }) as { ids: string[] }
    expect(added.ids).toHaveLength(2)
    expect(useStore.getState().past).toHaveLength(1)

    const conn = callAgentTool('connect', { fromId: added.ids[0], toId: added.ids[1], text: 'calls' }) as { id: string }
    expect(byId(conn.id)).toBeDefined()
    expect(useStore.getState().past).toHaveLength(2)

    callAgentTool('auto_layout', { direction: 'LR' })
    const a = byId(added.ids[0])!
    const b = byId(added.ids[1])!
    expect(b.x).toBeGreaterThan(a.x)
    expect(useStore.getState().past).toHaveLength(3)

    const desc = callAgentTool('describe_document') as { elementCount: number }
    expect(desc.elementCount).toBe(3)

    callAgentTool('update_elements', { patches: { [added.ids[0]]: { text: 'Updated A' } } })
    expect((byId(added.ids[0]) as NodeElement).text).toBe('Updated A')
    expect(useStore.getState().past).toHaveLength(4)

    callAgentTool('undo')
    expect((byId(added.ids[0]) as NodeElement).text).toBe('A')

    callAgentTool('delete_elements', { ids: [added.ids[1]] })
    expect(elements().map((e) => e.id)).not.toContain(added.ids[1])
  })

  test('list_catalog and zoom_to_fit return structured data', () => {
    expect(Array.isArray(callAgentTool('list_catalog'))).toBe(true)
    expect(callAgentTool('zoom_to_fit')).toHaveProperty('viewport')
    expect(agentTools.length).toBeGreaterThanOrEqual(14)
  })

  test('import_sql/export_sql and import_openapi/export_openapi validate, return warnings, and are single undo steps', () => {
    expect(() => callAgentTool('import_sql', {})).toThrow(/sql: required/)
    expect(() => callAgentTool('import_openapi', {})).toThrow(/spec: required/)

    const pastBefore = useStore.getState().past.length
    const sqlIn = callAgentTool('import_sql', {
      sql: 'CREATE TABLE users (id INT PRIMARY KEY); CREATE TABLE orders (id INT PRIMARY KEY, user_id INT REFERENCES users(id));',
    }) as { ids: string[]; warnings: unknown[] }
    expect(sqlIn.ids.length).toBeGreaterThanOrEqual(2)
    expect(Array.isArray(sqlIn.warnings)).toBe(true)
    expect(useStore.getState().past.length).toBe(pastBefore + 1)

    const sqlOut = callAgentTool('export_sql', { ids: sqlIn.ids }) as { sql: string; warnings: unknown[] }
    expect(sqlOut.sql).toMatch(/CREATE TABLE/i)
    expect(Array.isArray(sqlOut.warnings)).toBe(true)

    callAgentTool('undo')
    expect(elements()).toHaveLength(0)

    const spec = JSON.stringify({
      openapi: '3.0.3',
      info: { title: 'Demo', version: '1.0.0' },
      paths: { '/users': { get: { summary: 'List users', responses: { '200': { description: 'ok' } } } } },
    })
    const apiIn = callAgentTool('import_openapi', { spec }) as { ids: string[]; warnings: unknown[] }
    expect(apiIn.ids.length).toBe(1)
    expect(Array.isArray(apiIn.warnings)).toBe(true)
    expect(useStore.getState().past.length).toBe(pastBefore + 1)

    const apiOut = callAgentTool('export_openapi', { ids: apiIn.ids, title: 'Exported API' }) as {
      doc: { openapi: string; info: { title: string }; paths: Record<string, unknown> }
      warnings: unknown[]
    }
    expect(apiOut.doc.openapi).toBe('3.1.0')
    expect(apiOut.doc.info.title).toBe('Exported API')
    expect(apiOut.doc.paths).toHaveProperty('/users')
    expect(Array.isArray(apiOut.warnings)).toBe(true)

    callAgentTool('undo')
    expect(elements()).toHaveLength(0)
  })

  test('initAgent registers on document.modelContext and window.archboard', async () => {
    const registered: string[] = []
    const origWindow = globalThis.window
    const origDoc = globalThis.document
    const mockWindow = {} as Window & typeof globalThis
    const mockDoc = {
      modelContext: {
        registerTool: (tool: { name: string }) => {
          registered.push(tool.name)
        },
      },
    } as unknown as Document

    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true })
    Object.defineProperty(globalThis, 'document', { value: mockDoc, configurable: true })
    try {
      const dispose = initAgent()
      expect(mockWindow.archboard?.tools.length).toBe(agentTools.length)
      expect(typeof mockWindow.archboard?.call).toBe('function')
      expect(registered).toContain('describe_document')
      expect(registered).toContain('auto_layout')
      dispose()
    } finally {
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true })
      Object.defineProperty(globalThis, 'document', { value: origDoc, configurable: true })
    }
  })

  test('initAgent falls back to navigator.modelContext on older builds', () => {
    const registered: string[] = []
    const origWindow = globalThis.window
    const origDoc = globalThis.document
    const origNav = globalThis.navigator
    const mockWindow = {} as Window & typeof globalThis
    const mockDoc = {} as Document
    const mockNav = {
      modelContext: {
        registerTool: (tool: { name: string }) => {
          registered.push(tool.name)
        },
      },
    } as unknown as Navigator

    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true })
    Object.defineProperty(globalThis, 'document', { value: mockDoc, configurable: true })
    Object.defineProperty(globalThis, 'navigator', { value: mockNav, configurable: true })
    try {
      const dispose = initAgent()
      expect(registered).toContain('describe_document')
      dispose()
    } finally {
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true })
      Object.defineProperty(globalThis, 'document', { value: origDoc, configurable: true })
      Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true })
    }
  })
})
