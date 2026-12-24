/**
 * The model's tools, made from `agentTools`. `add_elements` and `update_elements` get precise schemas, shorthands for
 * arrows and catalog components, sanitized input and placement in free space; the rest run as they are.
 */
import { Graph, layout } from '@dagrejs/dagre'
import { jsonSchema, tool, type ToolSet } from 'ai'
import { adopt, boundsOf, canvasApi } from '../canvas'
import { addElements, makeElement, updateElements, type ElementInput, type ElementPatch } from '../core/commands'
import { beginGesture, cancelGesture, commitGesture, newId, useStore } from '../core/store'
import type { Box, Element } from '../core/types'
import { openApiToElements, sqlToElements } from '../interchange'
import { agentTools, callAgentTool, parseDoc, validateArgs, type JsonSchema } from '../io'
import { catalog, nodeAlign } from '../shapes'
import { recipes } from './prompt'

type Args = Record<string, unknown>
/** One element as the model describes it: document fields plus the shorthands. */
export type Spec = Args & { type?: string; id?: string; x?: unknown; y?: unknown }

const str: JsonSchema = { type: 'string' }
const num: JsonSchema = { type: 'number' }
const bool: JsonSchema = { type: 'boolean' }
const obj = (properties: Record<string, JsonSchema>, required?: string[], description?: string): JsonSchema =>
  ({ type: 'object', properties, ...(required && { required }), ...(description && { description }) })
const HEADS = ['none', 'arrow', 'triangle', 'dot', 'diamond', 'one', 'many', 'zero-one', 'zero-many']
const TYPES = ['node', 'rect', 'ellipse', 'diamond', 'note', 'text', 'frame', 'arrow', 'line', 'table', 'api', 'ui']

const fields: Record<string, JsonSchema> = {
  x: num, y: num, w: num, h: num,
  text: { type: 'string', description: 'Title or label. Arrows: the label on the line.' },
  name: { type: 'string', description: 'frame, table, api: title.' },
  kind: { type: 'string', description: 'node: component kind. ui: wireframe block.' },
  subtitle: str,
  icon: { type: 'string', description: "'lucide:<name>' or 'si:<brand>'." },
  props: { type: 'object', description: 'node, ui: string values only, e.g. {"replicas":"3"}.' },
  columns: { type: 'array', description: 'table rows.', items: obj({ name: str, dataType: str, pk: bool, fk: bool, unique: bool, nullable: bool }, ['name']) },
  baseUrl: str,
  endpoints: { type: 'array', description: 'api rows.', items: obj({ method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'WS'] }, path: str, summary: str, request: str, response: str }, ['method', 'path']) },
  from: { type: 'string', description: 'arrow, line: id of the element it starts at (same call or existing).' },
  to: { type: 'string', description: 'arrow, line: id of the element it ends at.' },
  fromPort: { type: 'string', description: "Column name of a table, or 'METHOD /path' of an api." },
  toPort: str,
  routing: { type: 'string', enum: ['elbow', 'straight', 'curve'] },
  startHead: { type: 'string', enum: HEADS },
  endHead: { type: 'string', enum: HEADS },
  style: obj({
    stroke: str, fill: str, dash: { type: 'string', enum: ['solid', 'dashed', 'dotted'] }, strokeWidth: num,
    fontSize: num, align: { type: 'string', enum: ['left', 'center', 'right'] }, font: { type: 'string', enum: ['sans', 'mono'] },
  }),
}

const addSchema = obj({
  elements: {
    type: 'array',
    items: obj({
      type: { type: 'string', enum: TYPES, description: 'Required unless `catalog` is given.' },
      id: { type: 'string', description: 'Your own short unique id, to refer to this element from arrows and later calls.' },
      catalog: { type: 'string', description: 'Catalog component id from the system prompt; fills type, kind, icon and props.' },
      ...fields,
    }),
  },
}, ['elements'])

const updateSchema = obj({
  updates: { type: 'array', items: obj({ id: str, ...fields }, ['id'], 'Only the fields given change. `columns` and `endpoints` replace the whole list.') },
}, ['updates'])

// ---- building elements ----

const doc = () => useStore.getState().doc
const fail = (message: string): never => { throw new Error(message) }

/** Rows the model named: column ids are the names, so arrows can point at them. */
const rows = (list: unknown, idOf: (row: Args) => unknown) =>
  Array.isArray(list) ? list.map((row: Args) => ({ dataType: row.type, ...row, id: row.id ?? String(idOf(row) ?? '') })) : list

function normalize(spec: Spec): Spec {
  const out: Spec = { ...spec }
  if (out.text === undefined && typeof out.label === 'string') out.text = out.label
  if (out.columns) out.columns = rows(out.columns, (r) => r.name)
  if (out.endpoints) out.endpoints = rows(out.endpoints, (r) => `${r.method} ${r.path}`)
  return out
}

/** Expands `catalog` into the component's own elements. The first one takes the caller's id and overrides. */
function expand(spec: Spec): Spec[] {
  if (typeof spec.catalog !== 'string') return [normalize(spec)]
  const item = catalog.find((c) => c.id === spec.catalog) ?? fail(`Unknown catalog id "${spec.catalog}".`)
  const { catalog: _, type: __, ...own } = spec
  const [first, ...rest] = item.create() as unknown as Spec[]
  const dx = typeof spec.x === 'number' ? spec.x - Number(first.x ?? 0) : 0
  const dy = typeof spec.y === 'number' ? spec.y - Number(first.y ?? 0) : 0
  const merged = normalize({ ...first, ...own, props: { ...(first.props as Args), ...(own.props as Args) } })
  // The catalog sized the box for its own title.
  if (own.text !== undefined && own.w === undefined) delete merged.w
  return [merged, ...rest.map((e) => ({ ...e, x: Number(e.x ?? 0) + dx, y: Number(e.y ?? 0) + dy }))]
}

/** A node kind the catalog knows brings its icon along. */
const iconFor = (kind: unknown) => catalog.map((c) => c.create()[0] as unknown as Spec).find((e) => e.type === 'node' && e.kind === kind)?.icon

/** A port given by column name or by 'METHOD /path' becomes the row's id. */
function portId(target: Element | undefined, port: unknown): string | undefined {
  if (typeof port !== 'string' || !port) return undefined
  if (target?.type === 'table') return target.columns.find((c) => c.id === port || c.name === port)?.id ?? fail(`"${target.name}" has no column "${port}".`)
  if (target?.type === 'api') return target.endpoints.find((e) => e.id === port || `${e.method} ${e.path}` === port)?.id ?? fail(`"${target.name}" has no endpoint "${port}".`)
  return port
}

function bind(spec: Spec, find: (id: string) => Element | undefined) {
  const out: Spec = { ...spec }
  for (const [key, end] of [['from', 'start'], ['to', 'end']] as const) {
    const id = spec[key]
    if (typeof id !== 'string') continue
    const target = find(id) ?? fail(`No element with id "${id}" to connect ${key}.`)
    out[end] = { elementId: id, anchor: [0.5, 0.5], portId: portId(target, spec[`${key}Port`]) }
  }
  return out
}

/** Only known fields with valid values get into the document, the same rules as for opening a file. */
function sanitize(made: Element[]): Element[] {
  const ids = new Set(made.map((e) => e.id))
  const others = doc().elements.filter((e) => !ids.has(e.id))
  return parseDoc({ elements: [...others, ...made], files: doc().files }).elements.filter((e) => ids.has(e.id))
}

const isLine = (e: { type?: string }) => e.type === 'arrow' || e.type === 'line'

/** Stored size = drawn size, so overlap checks and later reads see what is on screen. */
function sized(e: Element): Element {
  if (isLine(e) || e.type === 'text' || e.angle) return e
  const b = boundsOf([e])
  return { ...e, w: Math.ceil(b.w), h: Math.ceil(b.h) }
}

/** Left-to-right layout for elements given without positions, following the arrows between them. */
function arrange(made: Element[], arrows: Spec[]) {
  const g = new Graph()
  g.setGraph({ rankdir: 'LR', nodesep: 56, ranksep: 110 })
  g.setDefaultEdgeLabel(() => ({}))
  const boxes = made.filter((e) => e.type !== 'frame')
  for (const e of boxes) g.setNode(e.id, { width: e.w, height: e.h })
  for (const { from, to } of arrows) if (g.hasNode(String(from)) && g.hasNode(String(to))) g.setEdge(String(from), String(to))
  layout(g)
  for (const e of boxes) {
    const p = g.node(e.id)
    e.x = Math.round(p.x! - e.w / 2)
    e.y = Math.round(p.y! - e.h / 2)
  }
}

/**
 * Models guess node widths, so a box often ends up across a new frame's edge. Where its middle is says which side
 * it was meant for: the frame grows around it, or it moves clear.
 */
function clearFrameEdges(boxes: Element[]) {
  for (const f of boxes.filter((e) => e.type === 'frame')) {
    for (const e of boxes) {
      const crosses = e.x < f.x + f.w && f.x < e.x + e.w && e.y < f.y + f.h && f.y < e.y + e.h
      if (e.type === 'frame' || !crosses || holds(f, e)) continue
      const cx = e.x + e.w / 2, cy = e.y + e.h / 2
      if (cx > f.x && cx < f.x + f.w && cy > f.y && cy < f.y + f.h) {
        const x = Math.min(f.x, e.x - 40), y = Math.min(f.y, e.y - 40)
        Object.assign(f, { x, y, w: Math.max(f.x + f.w, e.x + e.w + 40) - x, h: Math.max(f.y + f.h, e.y + e.h + 40) - y })
      } else if (cx <= f.x) e.x = f.x - 40 - e.w
      else if (cx >= f.x + f.w) e.x = f.x + f.w + 40
      else if (cy <= f.y) e.y = f.y - 40 - e.h
      else e.y = f.y + f.h + 40
    }
  }
}

// ---- free space ----

interface Spot { box: Box; frame: boolean }
const GAP = 16
const hit = (a: Box, b: Box) => a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP
const holds = (a: Box, b: Box) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h
const spot = (e: Element): Spot => ({ box: boundsOf([e]), frame: e.type === 'frame' })
const obstacles = () => doc().elements.filter((e) => !isLine(e)).map(spot)

/** The nearest offset at which nothing new covers anything old. A frame around something is not covering it. */
export function freeOffset(fresh: Spot[], old: Spot[]): [number, number] {
  const free = (dx: number, dy: number) => fresh.every(({ box, frame }) => {
    const b = { ...box, x: box.x + dx, y: box.y + dy }
    return old.every((o) => !hit(b, o.box) || (o.frame && holds(o.box, b)) || (frame && holds(b, o.box)))
  })
  if (free(0, 0)) return [0, 0]
  for (let d = 40; d <= 4000; d += 40)
    for (const [dx, dy] of [[0, d], [d, 0], [0, -d], [-d, 0]]) if (free(dx, dy)) return [dx, dy]
  return [0, Math.max(...old.map((o) => o.box.y + o.box.h)) + 80 - Math.min(...fresh.map((f) => f.box.y))]
}

/** Where to put something of this size so that it covers nothing, near the middle of the view. */
function freeCenter(inputs: ElementInput[]) {
  const made = inputs.map(makeElement).filter((e) => !isLine(e)), c = canvasApi.center()
  if (!made.length) return c
  const b = boundsOf(made)
  const [dx, dy] = freeOffset([{ box: { x: c.x - b.w / 2, y: c.y - b.h / 2, w: b.w, h: b.h }, frame: false }], obstacles())
  return { x: Math.round(c.x + dx), y: Math.round(c.y + dy) }
}

/** Zooms out to the diagram when something new is outside what is on screen. */
function reveal(ids: string[]) {
  const rect = globalThis.document?.querySelector('[data-canvas]')?.getBoundingClientRect()
  const made = doc().elements.filter((e) => ids.includes(e.id))
  if (!rect || !made.length) return
  const a = canvasApi.screenToWorld(rect.left, rect.top), z = canvasApi.screenToWorld(rect.right, rect.bottom)
  if (!holds({ x: a.x, y: a.y, w: z.x - a.x, h: z.y - a.y }, boundsOf(made))) canvasApi.zoomToFit()
}

function step<T>(fn: () => T): T {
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

function add(args: Args) {
  const specs = (args.elements as Spec[]).flatMap(expand)
  const existing = new Map(doc().elements.map((e) => [e.id, e]))
  const taken = new Set(existing.keys())
  // Models reuse short ids like `api`. The new element gets another one, and this call's arrows follow it.
  const renamed = new Map<string, string>()
  const withIds: (Spec & { id: string })[] = specs.map((spec) => {
    const asked = spec.id ? String(spec.id) : newId()
    let id = asked
    for (let n = 2; taken.has(id); n++) id = `${asked}-${n}`
    taken.add(id)
    if (id !== asked && existing.has(asked) && !isLine(spec)) renamed.set(asked, id)
    return { ...spec, id }
  })
  for (const s of withIds) if (isLine(s)) for (const end of ['from', 'to']) s[end] = renamed.get(String(s[end])) ?? s[end]
  const build = (spec: Spec): Element => {
    const { from: _, to: __, fromPort: ___, toPort: ____, catalog: _____, label: ______, ...input } = spec
    if (input.type === 'node') {
      input.icon ??= iconFor(input.kind)
      input.style = { align: nodeAlign(), ...(input.style as Args) }
    }
    return makeElement(input as unknown as ElementInput)
  }
  const boxes = sanitize(withIds.filter((s) => !isLine(s)).map(build)).map(sized)
  if (withIds.some((s) => !isLine(s) && (s.x === undefined || s.y === undefined))) arrange(boxes, withIds.filter(isLine))
  clearFrameEdges(boxes)
  const made = new Map(boxes.map((e) => [e.id, e]))
  const lines = withIds.filter(isLine).map((s) => build(bind(s, (id) => made.get(id) ?? existing.get(id))))
  // Notes are placed one by one, to stay beside what they talk about; anything else moves as one piece.
  const old = obstacles()
  if (boxes.every((e) => e.type === 'note')) {
    for (const e of boxes) {
      const [dx, dy] = freeOffset([spot(e)], old)
      e.x += dx
      e.y += dy
      old.push(spot({ ...e }))
    }
  } else if (boxes.length) {
    const [dx, dy] = freeOffset(boxes.map(spot), old)
    for (const e of [...boxes, ...lines.filter((l) => !('start' in l && l.start))]) {
      e.x += dx
      e.y += dy
    }
  }
  // Frames lie behind their contents.
  const frames = boxes.filter((e) => e.type === 'frame').sort((a, b) => b.w * b.h - a.w * a.h)
  const all = [...frames, ...boxes.filter((e) => e.type !== 'frame'), ...(lines.length ? sanitizeLines(lines, boxes) : [])]
  const ids = step(() => {
    const added = addElements(all as unknown as ElementInput[])
    const inside = doc().elements.filter((e) => !e.frameId && frames.some((f) => f.id !== e.id && holds(f, spot(e).box))).map((e) => e.id)
    adopt([...added, ...inside])
    return added
  })
  reveal(ids)
  return {
    added: doc().elements.filter((e) => ids.includes(e.id)).map((e) => ({ id: e.id, type: e.type, x: e.x, y: e.y, w: e.w, h: e.h })),
    ...(renamed.size && { renamed: Object.fromEntries(renamed) }),
  }
}

/** Like `sanitize`, for lines whose ends may be elements that are about to be added. */
function sanitizeLines(lines: Element[], boxes: Element[]) {
  const ids = new Set(lines.map((e) => e.id))
  return parseDoc({ elements: [...doc().elements, ...boxes, ...lines], files: doc().files }).elements.filter((e) => ids.has(e.id))
}

function update(args: Args) {
  const all = new Map(doc().elements.map((e) => [e.id, e]))
  const patches: Record<string, ElementPatch> = {}
  for (const raw of args.updates as Spec[]) {
    const e = all.get(String(raw.id)) ?? fail(`No element with id "${String(raw.id)}".`)
    const { id: _, type: __, catalog: ___, ...rest } = normalize(raw)
    // A patch would change the source and leave the old picture.
    if (rest.mermaid !== undefined) fail('Change a Mermaid diagram with draw_mermaid and its id.')
    const bound = isLine(e) ? bind(rest, (id) => all.get(id)) : rest
    const { from: ____, to: _____, fromPort: ______, toPort: _______, label: ________, ...patch } = bound
    patches[e.id] = { ...patches[e.id], ...patch, style: { ...patches[e.id]?.style, ...(patch.style as Args) } }
  }
  const ids = Object.keys(patches)
  const next = sanitize(ids.map((id) => {
    const e = all.get(id)!, p = patches[id]
    return { ...e, ...p, id, type: e.type, style: { ...e.style, ...p.style } } as Element
  })).map(sized)
  // What is inside a frame moves with it.
  for (const e of next) {
    const before = all.get(e.id)!
    if (e.type !== 'frame' || (e.x === before.x && e.y === before.y)) continue
    for (const child of doc().elements) {
      if (child.frameId === e.id && !patches[child.id]) next.push({ ...child, x: child.x + e.x - before.x, y: child.y + e.y - before.y })
    }
  }
  step(() => updateElements(Object.fromEntries(next.map((e) => [e.id, e as unknown as ElementPatch]))))
  return { updated: ids }
}

// ---- the tool set ----

/** Where a tool without a position of its own would put things, moved to free space. */
function placed(name: string, args: Args): Args {
  if (typeof args.x === 'number' && typeof args.y === 'number') return args
  const inputs: ElementInput[] | null =
    name === 'insert_catalog_item' ? catalog.find((c) => c.id === args.id)?.create() ?? null
    : name === 'insert_cloud_icon' ? [{ type: 'node' }]
    : name === 'import_sql' ? sqlToElements(String(args.sql)).elements
    : name === 'import_openapi' ? openApiToElements(String(args.spec)).elements
    : null
  return inputs ? { ...args, ...freeCenter(inputs) } : args
}

const overrides: Record<string, { description: string; inputSchema: JsonSchema; execute: (args: Args) => unknown }> = {
  add_elements: {
    description: 'Add elements, arrows included, in one call. Arrows use `from` and `to`. Positions: give x,y to every element, or to none for automatic left-to-right layout.',
    inputSchema: addSchema,
    execute: add,
  },
  update_elements: { description: 'Change existing elements by id: move, rename, restyle, reconnect arrows.', inputSchema: updateSchema, execute: update },
  draw_mermaid: {
    description: agentTools.find((t) => t.name === 'draw_mermaid')!.description,
    inputSchema: agentTools.find((t) => t.name === 'draw_mermaid')!.inputSchema,
    async execute(args) {
      const out = await callAgentTool('draw_mermaid', args) as { id: string }
      reveal([out.id])
      return out
    },
  },
  connect: {
    description: agentTools.find((t) => t.name === 'connect')!.description,
    inputSchema: agentTools.find((t) => t.name === 'connect')!.inputSchema,
    execute(args) {
      const find = (id: unknown) => doc().elements.find((e) => e.id === id)
      return callAgentTool('connect', {
        ...args,
        ...(args.fromPort !== undefined && { fromPort: portId(find(args.fromId), args.fromPort) }),
        ...(args.toPort !== undefined && { toPort: portId(find(args.toId), args.toPort) }),
      })
    },
  },
}

/** Checks beyond the JSON schema. Depends only on the arguments, so old calls in the history stay valid. */
function check(name: string, schema: JsonSchema, value: unknown) {
  validateArgs(schema, value)
  if (name !== 'add_elements') return
  for (const [i, spec] of ((value as Args).elements as Spec[]).entries()) {
    if (spec.catalog !== undefined && !catalog.some((c) => c.id === spec.catalog)) fail(`args.elements[${i}].catalog: unknown catalog id "${String(spec.catalog)}"`)
    if (!spec.type && !spec.catalog) fail(`args.elements[${i}]: needs \`type\` or \`catalog\``)
  }
}

/** Everything that changes the canvas waits for the user in Ask mode. Reading and zooming do not. */
export const changesCanvas = (name: string) =>
  name !== 'read_recipe' && !agentTools.find((t) => t.name === name)?.annotations?.readOnlyHint

export interface ToolHooks {
  /** Runs a change. Refuses when the chat's canvas is no longer the open one. */
  guard: (fn: () => unknown) => Promise<unknown>
}

/** In a fixed order, which prompt caching relies on. No `undo`: the user has their own. */
export function makeTools({ guard }: ToolHooks): ToolSet {
  const define = (name: string, description: string, schema: JsonSchema, run: (args: Args) => unknown) => tool({
    description,
    inputSchema: jsonSchema<Args>(schema as Parameters<typeof jsonSchema>[0], {
      validate(value) {
        try {
          check(name, schema, value)
          return { success: true, value: value as Args }
        } catch (error) {
          return { success: false, error: error as Error }
        }
      },
    }),
    execute: async (args: Args) => (changesCanvas(name) ? guard(() => run(args)) : run(args)),
  })
  const set: ToolSet = {}
  for (const t of agentTools) {
    if (t.name === 'undo') continue
    const own = overrides[t.name]
    set[t.name] = define(t.name, own?.description ?? t.description, own?.inputSchema ?? t.inputSchema,
      own?.execute ?? ((args) => callAgentTool(t.name, placed(t.name, args))))
  }
  set.read_recipe = define('read_recipe', 'Read the instructions of a recipe listed in the system prompt.',
    obj({ name: { type: 'string', enum: recipes.map((r) => r.name) } }, ['name']),
    (args) => recipes.find((r) => r.name === args.name)!.body)
  return set
}
