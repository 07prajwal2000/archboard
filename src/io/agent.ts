import { Graph, layout } from '@dagrejs/dagre'
import { canvasApi, removeElements } from '../canvas'
import { clouds, insertCloudIcon, loadCloud, searchCloud, type CloudId } from '../cloud'
import {
  addElements,
  byId,
  connect,
  elements,
  insertAt,
  updateElements,
  type ElementInput,
  type ElementPatch,
} from '../core/commands'
import { beginGesture, cancelGesture, commitGesture, undo, useStore } from '../core/store'
import type { ArrowHead, Element, LineElement } from '../core/types'
import { elementsToOpenApi, elementsToSqlWithWarnings, openApiToElements, sqlToElements } from '../interchange'
import { catalog, nodeAlign } from '../shapes'
import { putDiagram } from './diagram'

export interface JsonSchema {
  type?: string | string[]
  description?: string
  properties?: Record<string, JsonSchema>
  required?: string[]
  items?: JsonSchema
  enum?: readonly (string | number | boolean)[]
  additionalProperties?: boolean | JsonSchema
  minimum?: number
  maximum?: number
}

export interface AgentTool {
  name: string
  description: string
  inputSchema: JsonSchema
  annotations?: { readOnlyHint?: boolean }
  execute: (args: Record<string, unknown>) => unknown
}

type ModelContextLike = {
  registerTool: (
    tool: {
      name: string
      description: string
      inputSchema: JsonSchema
      annotations?: { readOnlyHint?: boolean }
      execute: (input: Record<string, unknown>) => Promise<{ content: { type: 'text'; text: string }[] }>
    },
    opts?: { signal?: AbortSignal },
  ) => unknown
}

declare global {
  interface Document {
    modelContext?: ModelContextLike
  }
  interface Navigator {
    modelContext?: ModelContextLike
  }
  interface Window {
    archboard?: {
      tools: Omit<AgentTool, 'execute'>[]
      call: (name: string, args?: Record<string, unknown>) => unknown
    }
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Lightweight JSON Schema validator for agent tool arguments. */
export function validateArgs(schema: JsonSchema, value: unknown, path = 'args'): void {
  if (schema.enum && !schema.enum.includes(value as string | number | boolean)) {
    throw new Error(`${path}: expected one of ${schema.enum.map(String).join(', ')}`)
  }
  const types = schema.type ? (Array.isArray(schema.type) ? schema.type : [schema.type]) : null
  if (types) {
    const ok = types.some((t) => {
      if (t === 'object') return isPlainObject(value)
      if (t === 'array') return Array.isArray(value)
      if (t === 'number') return typeof value === 'number' && Number.isFinite(value)
      if (t === 'integer') return typeof value === 'number' && Number.isInteger(value)
      if (t === 'string') return typeof value === 'string'
      if (t === 'boolean') return typeof value === 'boolean'
      if (t === 'null') return value === null
      return false
    })
    if (!ok) throw new Error(`${path}: expected type ${types.join('|')}`)
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) throw new Error(`${path}: must be >= ${schema.minimum}`)
    if (schema.maximum !== undefined && value > schema.maximum) throw new Error(`${path}: must be <= ${schema.maximum}`)
  }

  if (Array.isArray(value) && schema.items) {
    for (let i = 0; i < value.length; i++) {
      validateArgs(schema.items, value[i], `${path}[${i}]`)
    }
  }

  if (isPlainObject(value)) {
    if (schema.required) {
      for (const req of schema.required) {
        if (value[req] === undefined) throw new Error(`${path}.${req}: required`)
      }
    }
    if (schema.properties) {
      for (const [k, v] of Object.entries(value)) {
        if (v === undefined) continue
        const prop = schema.properties[k]
        if (prop) validateArgs(prop, v, `${path}.${k}`)
        else if (schema.additionalProperties === false) {
          throw new Error(`${path}.${k}: unknown property`)
        }
      }
    }
  }
}

function withUndo<T>(fn: () => T): T {
  beginGesture()
  try {
    const result = fn()
    commitGesture()
    return result
  } catch (err) {
    cancelGesture()
    throw err
  }
}

export function summarizeElement(e: Element): Record<string, unknown> {
  const base: Record<string, unknown> = { id: e.id, type: e.type, x: e.x, y: e.y, w: e.w, h: e.h }
  if (e.frameId) base.frameId = e.frameId
  if (e.locked) base.locked = true
  switch (e.type) {
    case 'rect':
    case 'ellipse':
    case 'diamond':
    case 'note':
    case 'text':
      return { ...base, text: e.text }
    case 'frame':
      return { ...base, name: e.name }
    case 'image':
      return { ...base, fileId: e.fileId, ...(e.mermaid !== undefined && { mermaid: e.mermaid }) }
    case 'line':
    case 'arrow':
      return {
        ...base,
        text: e.text,
        routing: e.routing,
        start: e.start,
        end: e.end,
        startHead: e.startHead,
        endHead: e.endHead,
      }
    case 'node':
      return { ...base, kind: e.kind, text: e.text, subtitle: e.subtitle, icon: e.icon, props: e.props }
    case 'table':
      return { ...base, name: e.name, columns: e.columns }
    case 'api':
      return { ...base, name: e.name, baseUrl: e.baseUrl, endpoints: e.endpoints }
    case 'ui':
      return { ...base, kind: e.kind, text: e.text, props: e.props }
    case 'draw':
      return { ...base, pointCount: e.points.length }
  }
}

export function autoLayout(opts: {
  ids?: string[]
  direction?: 'LR' | 'TB' | 'RL' | 'BT'
  nodesep?: number
  ranksep?: number
} = {}): { laidOut: string[] } {
  const all = elements()
  const allowed = opts.ids ? new Set(opts.ids) : null
  const nodes = all.filter((e) =>
    e.type !== 'line' &&
    e.type !== 'arrow' &&
    e.type !== 'frame' &&
    (!allowed || allowed.has(e.id)),
  )
  if (!nodes.length) return { laidOut: [] }

  const nodeIds = new Set(nodes.map((n) => n.id))
  const g = new Graph()
  g.setGraph({
    rankdir: opts.direction ?? 'LR',
    nodesep: opts.nodesep ?? 60,
    ranksep: opts.ranksep ?? 100,
  })
  g.setDefaultEdgeLabel(() => ({}))

  for (const n of nodes) {
    g.setNode(n.id, { width: Math.max(n.w, 40), height: Math.max(n.h, 30) })
  }
  for (const e of all) {
    if (e.type !== 'line' && e.type !== 'arrow') continue
    const from = e.start?.elementId
    const to = e.end?.elementId
    if (from && to && from !== to && nodeIds.has(from) && nodeIds.has(to)) {
      g.setEdge(from, to)
    }
  }

  layout(g)

  const patches: Record<string, ElementPatch> = {}
  for (const n of nodes) {
    const pos = g.node(n.id)
    if (!pos || pos.x === undefined || pos.y === undefined) continue
    patches[n.id] = {
      x: Math.round(pos.x - n.w / 2),
      y: Math.round(pos.y - n.h / 2),
    }
  }
  updateElements(patches)
  return { laidOut: nodes.map((n) => n.id) }
}

const VALID_TYPES = [
  'rect', 'ellipse', 'diamond', 'note', 'text', 'draw', 'image', 'frame',
  'line', 'arrow', 'node', 'table', 'api', 'ui',
] as const

const VALID_HEADS: ArrowHead[] = ['none', 'arrow', 'triangle', 'dot', 'diamond', 'one', 'many', 'zero-one', 'zero-many']

export const agentTools: AgentTool[] = [
  {
    name: 'describe_document',
    description: 'Return the current document metadata, viewport, selection, files, and summarized elements.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    execute() {
      const { doc, selection } = useStore.getState()
      return {
        id: doc.id,
        name: doc.name,
        version: doc.version,
        viewport: doc.viewport,
        selection,
        elementCount: doc.elements.length,
        files: Object.entries(doc.files).map(([id, f]) => ({ id, name: f.name, mime: f.mime })),
        elements: doc.elements.map(summarizeElement),
      }
    },
  },
  {
    name: 'list_catalog',
    description: 'List available catalog items that can be inserted with insert_catalog_item.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional search text matching label, category, or keywords.' },
        category: { type: 'string', description: 'Optional exact category filter.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    execute(args) {
      const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
      const cat = typeof args.category === 'string' ? args.category.trim().toLowerCase() : ''
      return catalog
        .filter((item) => {
          if (cat && item.category.toLowerCase() !== cat) return false
          if (!q) return true
          return (
            item.id.toLowerCase().includes(q) ||
            item.label.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q) ||
            item.keywords.some((k) => k.toLowerCase().includes(q))
          )
        })
        .map(({ id, label, category, keywords, icon }) => ({ id, label, category, keywords, icon }))
    },
  },
  {
    name: 'insert_catalog_item',
    description: 'Insert a catalog item by id centered at (x, y), or at the viewport center if omitted.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Catalog item id from list_catalog.' },
        x: { type: 'number', description: 'World x coordinate.' },
        y: { type: 'number', description: 'World y coordinate.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    execute(args) {
      const id = String(args.id)
      const item = catalog.find((c) => c.id === id)
      if (!item) throw new Error(`Unknown catalog item: ${id}`)
      const center = canvasApi.center()
      const x = typeof args.x === 'number' ? args.x : center.x
      const y = typeof args.y === 'number' ? args.y : center.y
      const ids = withUndo(() => insertAt(item.create(), { x, y }))
      return { ids }
    },
  },
  {
    name: 'add_elements',
    description: 'Add one or more elements to the document as a single undo step. A "note" is a sticky note with `text`, for comments, open questions and decisions.',
    inputSchema: {
      type: 'object',
      properties: {
        elements: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: VALID_TYPES },
            },
            required: ['type'],
          },
        },
        select: { type: 'boolean', description: 'Select the newly created elements (default true).' },
      },
      required: ['elements'],
      additionalProperties: false,
    },
    execute(args) {
      const list = (args.elements as ElementInput[]).map((e) =>
        e.type === 'node' ? { ...e, style: { align: nodeAlign(), ...e.style } } : e,
      )
      const select = args.select !== false
      const ids = withUndo(() => addElements(list, select))
      return { ids }
    },
  },
  {
    name: 'draw_mermaid',
    description:
      'Draw a Mermaid diagram as one picture, or redraw the one with `id`. Use only when the user asks for Mermaid or to change a Mermaid diagram; otherwise use add_elements, whose elements stay editable and connectable.',
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', description: 'Mermaid source. Leave colors out: they follow the theme and style.stroke and style.fill.' },
        id: { type: 'string', description: 'An existing Mermaid diagram to replace.' },
        x: { type: 'number', description: 'World x center of a new diagram (defaults to free space).' },
        y: { type: 'number', description: 'World y center of a new diagram.' },
      },
      required: ['source'],
      additionalProperties: false,
    },
    async execute(args) {
      const at = typeof args.x === 'number' && typeof args.y === 'number' ? { x: args.x, y: args.y } : undefined
      return { id: await putDiagram(typeof args.id === 'string' ? args.id : null, String(args.source), at) }
    },
  },
  {
    name: 'update_elements',
    description: 'Patch elements by id (shallow merge, style merges one level deeper) as a single undo step.',
    inputSchema: {
      type: 'object',
      properties: {
        patches: {
          type: 'object',
          description: 'Map of element id to partial element fields.',
        },
      },
      required: ['patches'],
      additionalProperties: false,
    },
    execute(args) {
      const patches = args.patches as Record<string, ElementPatch>
      const updated = Object.keys(patches).filter((id) => Boolean(byId(id)))
      withUndo(() => updateElements(patches))
      return { updated }
    },
  },
  {
    name: 'delete_elements',
    description: 'Delete elements by id as a single undo step.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' } },
      },
      required: ['ids'],
      additionalProperties: false,
    },
    execute(args) {
      const ids = args.ids as string[]
      const existing = ids.filter((id) => Boolean(byId(id)))
      withUndo(() => removeElements(existing))
      return { deleted: existing }
    },
  },
  {
    name: 'connect',
    description: 'Connect two elements with a bound arrow as a single undo step.',
    inputSchema: {
      type: 'object',
      properties: {
        fromId: { type: 'string' },
        toId: { type: 'string' },
        text: { type: 'string' },
        routing: { type: 'string', enum: ['straight', 'elbow', 'curve'] },
        startHead: { type: 'string', enum: VALID_HEADS },
        endHead: { type: 'string', enum: VALID_HEADS },
        fromPort: { type: 'string' },
        toPort: { type: 'string' },
      },
      required: ['fromId', 'toId'],
      additionalProperties: false,
    },
    execute(args) {
      const opts: Partial<Omit<LineElement, 'type' | 'style' | 'start' | 'end'>> & { fromPort?: string; toPort?: string } = {}
      if (typeof args.text === 'string') opts.text = args.text
      if (args.routing === 'straight' || args.routing === 'elbow' || args.routing === 'curve') opts.routing = args.routing
      if (typeof args.startHead === 'string') opts.startHead = args.startHead as ArrowHead
      if (typeof args.endHead === 'string') opts.endHead = args.endHead as ArrowHead
      if (typeof args.fromPort === 'string') opts.fromPort = args.fromPort
      if (typeof args.toPort === 'string') opts.toPort = args.toPort
      const id = withUndo(() => connect(String(args.fromId), String(args.toId), opts))
      return { id }
    },
  },
  {
    name: 'auto_layout',
    description: 'Arrange elements automatically using dagre graph layout as a single undo step.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'Optional subset of element ids to lay out.' },
        direction: { type: 'string', enum: ['LR', 'TB', 'RL', 'BT'] },
        nodesep: { type: 'number', minimum: 0, maximum: 1000 },
        ranksep: { type: 'number', minimum: 0, maximum: 1000 },
      },
      additionalProperties: false,
    },
    execute(args) {
      return withUndo(() =>
        autoLayout({
          ids: Array.isArray(args.ids) ? (args.ids as string[]) : undefined,
          direction: args.direction as 'LR' | 'TB' | 'RL' | 'BT' | undefined,
          nodesep: typeof args.nodesep === 'number' ? args.nodesep : undefined,
          ranksep: typeof args.ranksep === 'number' ? args.ranksep : undefined,
        }),
      )
    },
  },
  {
    name: 'zoom_to_fit',
    description: 'Zoom and pan the viewport to fit the given elements, or the whole document if omitted.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    execute(args) {
      const ids = Array.isArray(args.ids) ? (args.ids as string[]) : undefined
      canvasApi.zoomToFit(ids)
      return { viewport: useStore.getState().doc.viewport }
    },
  },
  {
    name: 'undo',
    description: 'Undo the last content change.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    execute() {
      const before = useStore.getState().past.length
      undo()
      return { undone: useStore.getState().past.length < before }
    },
  },
  {
    name: 'import_sql',
    description: 'Import SQL DDL (Postgres-first, tolerates MySQL/SQLite) into table elements and FK arrows as a single undo step.',
    inputSchema: {
      type: 'object',
      properties: {
        sql: { type: 'string', description: 'SQL DDL text to parse.' },
        x: { type: 'number', description: 'Optional world x center (defaults to viewport center).' },
        y: { type: 'number', description: 'Optional world y center (defaults to viewport center).' },
      },
      required: ['sql'],
      additionalProperties: false,
    },
    execute(args) {
      const { elements: imported, warnings } = sqlToElements(String(args.sql))
      if (!imported.length) return { ids: [], warnings }
      const center = canvasApi.center()
      const x = typeof args.x === 'number' ? args.x : center.x
      const y = typeof args.y === 'number' ? args.y : center.y
      const ids = withUndo(() => insertAt(imported, { x, y }))
      return { ids, warnings }
    },
  },
  {
    name: 'export_sql',
    description: 'Export table elements and FK arrows (or the given element ids) as SQL DDL with warnings.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'Optional subset of element ids to export.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    execute(args) {
      const all = elements()
      const allowed = Array.isArray(args.ids) ? new Set(args.ids as string[]) : null
      const els = allowed ? all.filter((e) => allowed.has(e.id)) : all
      return elementsToSqlWithWarnings(els)
    },
  },
  {
    name: 'import_openapi',
    description: 'Import an OpenAPI 3.x JSON document into API elements as a single undo step.',
    inputSchema: {
      type: 'object',
      properties: {
        spec: { type: 'string', description: 'OpenAPI 3.x JSON document text.' },
        x: { type: 'number', description: 'Optional world x center (defaults to viewport center).' },
        y: { type: 'number', description: 'Optional world y center (defaults to viewport center).' },
      },
      required: ['spec'],
      additionalProperties: false,
    },
    execute(args) {
      const { elements: imported, warnings } = openApiToElements(String(args.spec))
      if (!imported.length) return { ids: [], warnings }
      const center = canvasApi.center()
      const x = typeof args.x === 'number' ? args.x : center.x
      const y = typeof args.y === 'number' ? args.y : center.y
      const ids = withUndo(() => insertAt(imported, { x, y }))
      return { ids, warnings }
    },
  },
  {
    name: 'export_openapi',
    description: 'Export API elements (or the given element ids) as an OpenAPI 3.1 JSON document with warnings.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'Optional subset of element ids to export.' },
        title: { type: 'string', description: 'Optional API title (defaults to the document name).' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    execute(args) {
      const { doc } = useStore.getState()
      const allowed = Array.isArray(args.ids) ? new Set(args.ids as string[]) : null
      const els = allowed ? doc.elements.filter((e) => allowed.has(e.id)) : doc.elements
      const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : doc.name
      return elementsToOpenApi(els, title)
    },
  },
  {
    name: 'search_cloud_icons',
    description: 'Search official AWS, Azure, and Google Cloud icon packs (lazy-loaded on demand).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search text (e.g. s3, ec2, aks, gke, bigquery, pubsub).' },
        cloud: { type: 'string', enum: ['aws', 'azure', 'gcp'], description: 'Optional cloud pack filter.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Max results to return (default 15).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    async execute(args) {
      const query = String(args.query)
      const limit = typeof args.limit === 'number' ? args.limit : 15
      const targets: CloudId[] = typeof args.cloud === 'string'
        ? [args.cloud as CloudId]
        : clouds.map((c) => c.id)
      const loaded = await Promise.all(targets.map((id) => loadCloud(id)))
      const matches = searchCloud(loaded.flat(), query).slice(0, limit)
      return matches.map(({ id, label, short, category, keywords }) => ({ id, label, short, category, keywords }))
    },
  },
  {
    name: 'insert_cloud_icon',
    description: 'Insert an official cloud icon as a labelled node with embedded SVG data URL as a single undo step.',
    inputSchema: {
      type: 'object',
      properties: {
        cloud: { type: 'string', enum: ['aws', 'azure', 'gcp'], description: 'Cloud pack id.' },
        id: { type: 'string', description: 'Icon id returned by search_cloud_icons.' },
        x: { type: 'number', description: 'World x center (defaults to viewport center).' },
        y: { type: 'number', description: 'World y center (defaults to viewport center).' },
      },
      required: ['cloud', 'id'],
      additionalProperties: false,
    },
    async execute(args) {
      const icons = await loadCloud(args.cloud as CloudId)
      const icon = icons.find((i) => i.id === args.id)
      if (!icon) throw new Error(`Unknown ${String(args.cloud)} icon: ${String(args.id)}`)
      const center = canvasApi.center()
      const x = typeof args.x === 'number' ? args.x : center.x
      const y = typeof args.y === 'number' ? args.y : center.y
      const ids = insertCloudIcon(icon, { x, y })
      return { ids }
    },
  },
]

/** Validates arguments and invokes a tool by name. */
export function callAgentTool(name: string, rawArgs: Record<string, unknown> = {}): unknown {
  const tool = agentTools.find((t) => t.name === name)
  if (!tool) throw new Error(`Unknown tool: ${name}`)
  const args = rawArgs ?? {}
  validateArgs(tool.inputSchema, args)
  return tool.execute(args)
}

/**
 * Exposes `window.archboard = { tools, call }` and registers WebMCP tools if the browser provides
 * `document.modelContext` (or legacy `navigator.modelContext`).
 */
export function initAgent(): () => void {
  const descriptors = agentTools.map(({ name, description, inputSchema, annotations }) => ({
    name,
    description,
    inputSchema,
    annotations,
  }))

  if (typeof window !== 'undefined') {
    window.archboard = {
      tools: descriptors,
      call: (name, args) => callAgentTool(name, args),
    }
  }

  const mc =
    (typeof document !== 'undefined' && document.modelContext) ||
    (typeof navigator !== 'undefined' && navigator.modelContext) ||
    null

  if (!mc || typeof mc.registerTool !== 'function') {
    return () => {}
  }

  const controller = new AbortController()
  for (const tool of agentTools) {
    try {
      void mc.registerTool(
        {
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: tool.annotations,
          execute: async (input) => {
            try {
              const result = await callAgentTool(tool.name, input)
              return { content: [{ type: 'text', text: JSON.stringify(result) }] }
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err)
              return { content: [{ type: 'text', text: JSON.stringify({ error: message }) }] }
            }
          },
        },
        { signal: controller.signal },
      )
    } catch {
      // Ignore individual registration errors on experimental browser builds.
    }
  }

  return () => controller.abort()
}
