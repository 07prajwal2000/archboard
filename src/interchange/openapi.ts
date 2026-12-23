/** OpenAPI 3.x JSON importer and OpenAPI 3.1 exporter. */
import type { ElementInput } from '../core/commands'
import type { ApiElement, Element, Endpoint, HttpMethod } from '../core/types'
import { shapes } from '../shapes'
import { layoutGrid } from './layout'
import { MAX_INPUT_BYTES, makeId, utf8Bytes, type ImportResult, type Warning } from './types'

type JsonObject = Record<string, unknown>

const isRecord = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v)
const MAX_BODY_CHARS = 3000

const SUPPORTED_METHODS: Record<string, HttpMethod> = {
  get: 'GET',
  post: 'POST',
  put: 'PUT',
  patch: 'PATCH',
  delete: 'DELETE',
}

function unescapePointer(segment: string): string {
  return segment.replaceAll('~1', '/').replaceAll('~0', '~')
}

function refLabel(ref: string): string {
  const parts = ref.split('/')
  return unescapePointer(parts.at(-1) || ref)
}

function resolvePointer(root: JsonObject, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined
  const parts = ref.slice(2).split('/').map(unescapePointer)
  let cur: unknown = root
  for (const seg of parts) {
    if (!isRecord(cur) || !(seg in cur)) return undefined
    cur = cur[seg]
  }
  return cur
}

function makeResolver(root: JsonObject, warnings: Warning[]) {
  const warnedRefs = new Set<string>()
  const warnOnce = (key: string, message: string) => {
    if (warnedRefs.has(key)) return
    warnedRefs.add(key)
    warnings.push({ message })
  }

  function resolve(value: unknown, stack: Set<string>): unknown {
    if (!isRecord(value) || typeof value.$ref !== 'string') return value
    const ref = value.$ref
    if (!ref.startsWith('#/')) {
      warnOnce(`ext:${ref}`, `External $ref "${ref}" cannot be resolved locally.`)
      return { $external: refLabel(ref) }
    }
    if (stack.has(ref)) {
      warnOnce(`cyc:${ref}`, `Cyclic $ref detected for "${ref}"; stopped recursion.`)
      return { $circular: refLabel(ref) }
    }
    const target = resolvePointer(root, ref)
    if (target === undefined) {
      warnOnce(`miss:${ref}`, `Unresolved local $ref "${ref}".`)
      return { $unresolved: refLabel(ref) }
    }
    const next = new Set(stack)
    next.add(ref)
    return resolve(target, next)
  }

  function sampleFromSchema(raw: unknown, stack: Set<string>, depth = 0): unknown {
    if (depth > 6) return '…'
    if (isRecord(raw) && typeof raw.$ref === 'string') {
      const ref = raw.$ref
      if (stack.has(ref)) {
        warnOnce(`cyc:${ref}`, `Cyclic $ref detected for "${ref}"; stopped recursion.`)
        return `[circular: ${refLabel(ref)}]`
      }
      if (!ref.startsWith('#/')) {
        warnOnce(`ext:${ref}`, `External $ref "${ref}" cannot be resolved locally.`)
        return `[ref: ${refLabel(ref)}]`
      }
      const target = resolvePointer(root, ref)
      if (target === undefined) {
        warnOnce(`miss:${ref}`, `Unresolved local $ref "${ref}".`)
        return `[missing: ${refLabel(ref)}]`
      }
      const next = new Set(stack)
      next.add(ref)
      return sampleFromSchema(target, next, depth)
    }

    if (!isRecord(raw)) return null
    if ('$circular' in raw) return `[circular: ${String(raw.$circular)}]`
    if ('example' in raw) return raw.example
    if (Array.isArray(raw.examples) && raw.examples.length) return raw.examples[0]
    if (Array.isArray(raw.enum) && raw.enum.length) return raw.enum[0]
    if ('const' in raw) return raw.const

    if (Array.isArray(raw.allOf) && raw.allOf.length) {
      const merged: JsonObject = {}
      let isObj = false
      for (const part of raw.allOf) {
        const s = sampleFromSchema(part, stack, depth + 1)
        if (isRecord(s)) {
          Object.assign(merged, s)
          isObj = true
        }
      }
      return isObj ? merged : sampleFromSchema(raw.allOf[0], stack, depth + 1)
    }
    if (Array.isArray(raw.oneOf) && raw.oneOf.length) return sampleFromSchema(raw.oneOf[0], stack, depth + 1)
    if (Array.isArray(raw.anyOf) && raw.anyOf.length) return sampleFromSchema(raw.anyOf[0], stack, depth + 1)

    const type = Array.isArray(raw.type) ? raw.type.find((t) => t !== 'null') ?? raw.type[0] : raw.type
    if (type === 'object' || isRecord(raw.properties)) {
      const obj: JsonObject = {}
      const props = isRecord(raw.properties) ? raw.properties : {}
      for (const [k, v] of Object.entries(props)) {
        obj[k] = sampleFromSchema(v, stack, depth + 1)
      }
      return obj
    }
    if (type === 'array' || 'items' in raw) {
      const item = raw.items ? sampleFromSchema(raw.items, stack, depth + 1) : 'item'
      return [item]
    }
    if (type === 'integer') return 0
    if (type === 'number') return 0
    if (type === 'boolean') return true
    if (type === 'null') return null
    if (type === 'string') {
      if (raw.format === 'uuid') return 'uuid'
      if (raw.format === 'date-time') return '2026-01-01T00:00:00Z'
      if (raw.format === 'email') return 'user@example.com'
      if (raw.format === 'uri') return 'https://example.com'
      return 'string'
    }
    return {}
  }

  return { resolve, sampleFromSchema }
}

function formatBody(value: unknown): string {
  if (value === undefined || value === null) return ''
  let text = typeof value === 'string' ? value : ''
  if (!text) {
    try {
      text = JSON.stringify(value, null, 2)
    } catch {
      text = String(value)
    }
  }
  if (text.length > MAX_BODY_CHARS) {
    return `${text.slice(0, MAX_BODY_CHARS)}\n…`
  }
  return text
}

function extractMediaBody(
  obj: unknown,
  resolver: ReturnType<typeof makeResolver>,
): string {
  const resolved = resolver.resolve(obj, new Set())
  if (!isRecord(resolved)) return ''
  const content = isRecord(resolved.content) ? resolved.content : null
  if (!content) return typeof resolved.description === 'string' ? resolved.description : ''
  const media =
    (isRecord(content['application/json']) && content['application/json']) ||
    Object.values(content).find(isRecord)
  if (!isRecord(media)) return typeof resolved.description === 'string' ? resolved.description : ''

  if ('example' in media) return formatBody(media.example)
  if (isRecord(media.examples)) {
    const first = Object.values(media.examples)[0]
    const ex = resolver.resolve(first, new Set())
    if (isRecord(ex) && 'value' in ex) return formatBody(ex.value)
  }
  if ('schema' in media) {
    const sample = resolver.sampleFromSchema(media.schema, new Set())
    return formatBody(sample)
  }
  return typeof resolved.description === 'string' ? resolved.description : ''
}

function pickSuccessResponse(responses: unknown): { code: string; value: unknown } | null {
  if (!isRecord(responses)) return null
  const preferred = ['200', '201', '202', '203', '204']
  for (const code of preferred) {
    if (code in responses) return { code, value: responses[code] }
  }
  const twoXx = Object.keys(responses).find((k) => /^2\d\d$/.test(k))
  if (twoXx) return { code: twoXx, value: responses[twoXx] }
  if ('default' in responses) return { code: 'default', value: responses.default }
  const firstKey = Object.keys(responses)[0]
  return firstKey ? { code: firstKey, value: responses[firstKey] } : null
}

function looksLikeYaml(text: string): boolean {
  const trimmed = text.trimStart()
  return (
    trimmed.startsWith('---') ||
    /^(openapi|swagger|info|paths)\s*:/m.test(trimmed)
  )
}

function extractBaseUrl(servers: unknown): string {
  if (!Array.isArray(servers) || !servers.length) return ''
  const first = servers[0]
  if (isRecord(first) && typeof first.url === 'string') return first.url
  return ''
}

/** Parses OpenAPI 3.x JSON into `api` elements grouped by tag. YAML is rejected with a clear warning. */
export function openApiToElements(text: string): ImportResult {
  const warnings: Warning[] = []
  try {
    if (typeof text !== 'string' || !text.trim()) {
      warnings.push({ message: 'OpenAPI input is empty.' })
      return { elements: [], warnings }
    }
    if (utf8Bytes(text) > MAX_INPUT_BYTES) {
      warnings.push({ message: `OpenAPI input exceeds ${MAX_INPUT_BYTES / (1024 * 1024)} MiB limit.` })
      return { elements: [], warnings }
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      if (looksLikeYaml(text)) {
        warnings.push({ line: 1, message: 'YAML OpenAPI specs are not supported. Convert to OpenAPI 3.x JSON and try again.' })
      } else {
        warnings.push({ line: 1, message: 'Invalid JSON: could not parse OpenAPI document.' })
      }
      return { elements: [], warnings }
    }

    if (!isRecord(parsed)) {
      warnings.push({ message: 'OpenAPI root must be a JSON object.' })
      return { elements: [], warnings }
    }

    if (typeof parsed.swagger === 'string') {
      warnings.push({ message: `Swagger ${parsed.swagger} is not supported; expected OpenAPI 3.x JSON.` })
      return { elements: [], warnings }
    }

    if (typeof parsed.openapi !== 'string' || !parsed.openapi.startsWith('3.')) {
      warnings.push({ message: `Expected OpenAPI 3.x ("openapi": "3.x"), got ${JSON.stringify(parsed.openapi)}.` })
      return { elements: [], warnings }
    }

    if (!isRecord(parsed.paths)) {
      warnings.push({ message: 'OpenAPI document has no "paths" object.' })
      return { elements: [], warnings }
    }

    const docBaseUrl = extractBaseUrl(parsed.servers) || '/api'
    if (Array.isArray(parsed.servers) && parsed.servers.length > 1) {
      warnings.push({ message: `Multiple document servers found (${parsed.servers.length}); using "${docBaseUrl}".` })
    }
    if (isRecord(parsed.webhooks) && Object.keys(parsed.webhooks).length > 0) {
      warnings.push({ message: 'OpenAPI webhooks are not modeled as API endpoints and were skipped.' })
    }

    const infoTitle = isRecord(parsed.info) && typeof parsed.info.title === 'string' ? parsed.info.title : 'API'
    const resolver = makeResolver(parsed, warnings)

    const groups = new Map<string, { name: string; baseUrl: string; endpoints: Endpoint[] }>()
    let sawSecurity = false
    let sawCallbacks = false

    for (const [pathKey, rawPathItem] of Object.entries(parsed.paths)) {
      const pathItem = resolver.resolve(rawPathItem, new Set())
      if (!isRecord(pathItem)) continue
      const pathBaseUrl = extractBaseUrl(pathItem.servers)

      for (const [rawMethod, rawOp] of Object.entries(pathItem)) {
        const lower = rawMethod.toLowerCase()
        if (lower === 'parameters' || lower === 'summary' || lower === 'description' || lower === 'servers' || lower === '$ref') {
          continue
        }
        const method = SUPPORTED_METHODS[lower]
        if (!method) {
          if (['head', 'options', 'trace'].includes(lower)) {
            warnings.push({ message: `Skipped ${lower.toUpperCase()} ${pathKey} (method not supported in diagram model).` })
          }
          continue
        }
        const op = resolver.resolve(rawOp, new Set())
        if (!isRecord(op)) continue

        if (op.security) sawSecurity = true
        if (op.callbacks) sawCallbacks = true

        const tag =
          Array.isArray(op.tags) && typeof op.tags[0] === 'string' && op.tags[0].trim()
            ? op.tags[0].trim()
            : infoTitle
        const opBaseUrl = extractBaseUrl(op.servers) || pathBaseUrl || docBaseUrl

        let group = groups.get(tag)
        if (!group) {
          group = { name: tag, baseUrl: opBaseUrl, endpoints: [] }
          groups.set(tag, group)
        }

        const summary =
          typeof op.summary === 'string' && op.summary.trim()
            ? op.summary.trim()
            : typeof op.description === 'string'
              ? op.description.split('\n')[0].trim().slice(0, 80)
              : ''

        const request = op.requestBody ? extractMediaBody(op.requestBody, resolver) : ''
        const success = pickSuccessResponse(op.responses)
        const response = success ? extractMediaBody(success.value, resolver) : ''

        group.endpoints.push({
          id: makeId('ep', group.endpoints.length + 1),
          method,
          path: pathKey,
          summary,
          request,
          response,
        })
      }
    }

    if (sawSecurity) warnings.push({ message: 'Security schemes/requirements are not stored in the diagram model.' })
    if (sawCallbacks) warnings.push({ message: 'OpenAPI callbacks are not stored in the diagram model.' })

    const apiList = [...groups.values()].map((g, idx) => {
      const id = makeId('api', idx + 1)
      const endpoints = g.endpoints.map((ep, ei) => ({ ...ep, id: `${id}_e${ei + 1}` }))
      const dummy: ApiElement = {
        id, type: 'api', name: g.name, baseUrl: g.baseUrl, endpoints,
        x: 0, y: 0, w: 320, h: 0, angle: 0, groupIds: [], locked: false, frameId: null,
        style: { stroke: 'auto', fill: 'none', strokeWidth: 1.5, dash: 'solid', opacity: 1, radius: 6, fontSize: 13, font: 'sans', align: 'left' },
      }
      const min = shapes.api?.minSize?.(dummy) ?? { w: 360, h: 44 + Math.max(1, endpoints.length) * 30 }
      return { id, name: g.name, baseUrl: g.baseUrl, endpoints, w: Math.max(360, min.w), h: min.h }
    })

    const positions = layoutGrid(apiList.map((a) => ({ id: a.id, w: a.w, h: a.h })))
    const elements: ElementInput[] = apiList.map((a) => {
      const pos = positions.get(a.id) ?? { x: 0, y: 0 }
      return {
        id: a.id,
        type: 'api',
        name: a.name,
        baseUrl: a.baseUrl,
        endpoints: a.endpoints,
        x: pos.x,
        y: pos.y,
        w: a.w,
        h: a.h,
      }
    })

    return { elements, warnings }
  } catch (err) {
    warnings.push({ message: `Failed to import OpenAPI: ${err instanceof Error ? err.message : String(err)}` })
    return { elements: [], warnings }
  }
}

export interface OpenApiDocument {
  openapi: '3.1.0'
  info: { title: string; version: string }
  servers?: { url: string }[]
  tags?: { name: string }[]
  paths: Record<string, Record<string, unknown>>
}

export interface OpenApiExportResult {
  doc: OpenApiDocument
  warnings: Warning[]
}

function tryParseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false }
  }
}

function buildOperationId(method: string, path: string, tag: string, used: Set<string>): string {
  const base = `${method}_${tag}_${path}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || `${method.toLowerCase()}_op`
  let id = base
  let n = 2
  while (used.has(id)) id = `${base}_${n++}`
  used.add(id)
  return id
}

function normalizePathAndParams(rawPath: string, warnings: Warning[]): { path: string; parameters: JsonObject[] } {
  const withSlash = rawPath.startsWith('/') ? rawPath : `/${rawPath || ''}`
  // Convert Express-style /:id segments into OpenAPI {id} template parameters.
  const converted = withSlash.replace(/\/:([A-Za-z_][A-Za-z0-9_]*)/g, '/{$1}')
  const parameters: JsonObject[] = []
  const seen = new Set<string>()
  for (const match of converted.matchAll(/\{([^}]+)\}/g)) {
    const name = match[1].trim()
    if (!name) continue
    if (seen.has(name)) {
      warnings.push({ message: `Duplicate path parameter "{${name}}" in "${converted}".` })
      continue
    }
    seen.add(name)
    parameters.push({ name, in: 'path', required: true, schema: { type: 'string' } })
  }
  return { path: converted, parameters }
}

/** Exports `api` elements as a valid OpenAPI 3.1.0 document without inventing JSON Schemas from free-text bodies. */
export function elementsToOpenApi(elements: readonly Element[], title = 'Archboard API'): OpenApiExportResult {
  const warnings: Warning[] = []
  const apis = elements.filter((e): e is ApiElement => e.type === 'api')
  const paths: Record<string, Record<string, unknown>> = {}
  const tags: { name: string }[] = []
  const tagSet = new Set<string>()
  const serverUrls: string[] = []
  const usedOpIds = new Set<string>()

  for (const api of apis) {
    const base = api.baseUrl.trim()
    if (base && !serverUrls.includes(base)) serverUrls.push(base)
  }
  const sharedBase = serverUrls[0]

  for (const api of apis) {
    const tagName = api.name.trim() || 'API'
    if (!tagSet.has(tagName)) {
      tagSet.add(tagName)
      tags.push({ name: tagName })
    }
    const base = api.baseUrl.trim()

    for (const ep of api.endpoints) {
      if (ep.method === 'WS') {
        warnings.push({ message: `Skipped WS endpoint "${ep.path}" in "${tagName}" (OpenAPI 3.1 has no WebSocket path item).` })
        continue
      }

      const methodKey = ep.method.toLowerCase()
      const { path: normPath, parameters } = normalizePathAndParams(ep.path, warnings)
      const item = paths[normPath] ?? (paths[normPath] = {})

      if (methodKey in item) {
        warnings.push({ message: `Duplicate operation ${ep.method} ${normPath} in "${tagName}"; kept first definition.` })
        continue
      }

      const op: JsonObject = {
        tags: [tagName],
        operationId: buildOperationId(methodKey, normPath, tagName, usedOpIds),
      }
      if (ep.summary.trim()) op.summary = ep.summary.trim()
      if (parameters.length) op.parameters = parameters
      if (base && base !== sharedBase) {
        op.servers = [{ url: base }]
      }

      const reqText = ep.request.trim()
      if (reqText) {
        const parsed = tryParseJson(reqText)
        op.requestBody = parsed.ok
          ? { content: { 'application/json': { example: parsed.value } } }
          : { description: reqText, content: { 'text/plain': { example: reqText } } }
      }

      const resText = ep.response.trim()
      if (resText) {
        const parsed = tryParseJson(resText)
        op.responses = {
          '200': parsed.ok
            ? { description: 'OK', content: { 'application/json': { example: parsed.value } } }
            : { description: resText },
        }
      } else {
        op.responses = { '200': { description: 'OK' } }
      }

      item[methodKey] = op
    }
  }

  const doc: OpenApiDocument = {
    openapi: '3.1.0',
    info: { title, version: '1.0.0' },
    ...(sharedBase ? { servers: [{ url: sharedBase }] } : {}),
    ...(tags.length ? { tags } : {}),
    paths,
  }

  return { doc, warnings }
}
