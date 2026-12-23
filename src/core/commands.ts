/**
 * Semantic operations on the current document. UI, keyboard and AI agents (WebMCP) all go through
 * these, so an agent can do exactly what a person can. Arguments and results are plain JSON.
 */
import { change, defaultStyle, newId, setSelection, useStore } from './store'
import type { Element, ElementType, LineElement, Style } from './types'

/** Extract would miss members whose own `type` is a union, like ShapeElement. */
type Of<T extends ElementType, E = Element> = E extends { type: infer U } ? (T extends U ? E & { type: T } : never) : never
type Input<T extends ElementType> = { type: T } & Partial<Omit<Of<T>, 'type' | 'style'>> & { style?: Partial<Style> }
export type ElementInput = { [T in ElementType]: Input<T> }[ElementType]
export type ElementPatch = Record<string, unknown> & { style?: Partial<Style> }

/** Sticky note paper colors, as tokens that are the same in both themes. */
export const noteFills = ['yellow', 'orange', 'pink', 'purple', 'blue', 'green'].map((name) => ({ name, value: `var(--color-note-${name})` }))
/** What a new note starts with, whatever the remembered style says. `stroke` is its text color; 'auto' is the dark note ink. */
export const noteStyle: Style = { ...defaultStyle, fill: noteFills[0].value, radius: 2, align: 'left' }
const styleFor = (type: ElementType): Partial<Style> =>
  type === 'note' ? { fill: noteStyle.fill, stroke: noteStyle.stroke, align: noteStyle.align, fontSize: noteStyle.fontSize, radius: noteStyle.radius } : {}

const blank: { [T in ElementType]: () => Partial<Of<T>> } = {
  rect: () => ({ w: 160, h: 80, text: '' } as Partial<Of<'rect'>>),
  ellipse: () => ({ w: 140, h: 90, text: '' } as Partial<Of<'ellipse'>>),
  diamond: () => ({ w: 140, h: 100, text: '' } as Partial<Of<'diamond'>>),
  note: () => ({ w: 180, h: 140, text: '' } as Partial<Of<'note'>>),
  text: () => ({ w: 100, h: 20, text: '', autoWidth: true }),
  draw: () => ({ w: 0, h: 0, points: [], pressures: [] }),
  image: () => ({ w: 200, h: 200, fileId: '' }),
  frame: () => ({ w: 640, h: 400, name: 'Frame' }),
  line: () => ({ w: 0, h: 0, points: [[0, 0], [120, 0]], routing: 'straight', start: null, end: null, startHead: 'none', endHead: 'none', text: '' }),
  arrow: () => ({ w: 0, h: 0, points: [[0, 0], [120, 0]], routing: 'elbow', start: null, end: null, startHead: 'none', endHead: 'arrow', text: '' }),
  node: () => ({ w: 176, h: 64, kind: 'service', text: 'Service', subtitle: '', icon: null, props: {} }),
  table: () => ({ w: 260, h: 0, name: 'table', columns: [] }),
  api: () => ({ w: 340, h: 0, name: 'API', baseUrl: '/api', endpoints: [] }),
  ui: () => ({ w: 160, h: 40, kind: 'button', text: '', props: {} }),
}

export const elements = () => useStore.getState().doc.elements
export const byId = (id: string) => elements().find((e) => e.id === id)

/** Fills defaults without touching the document. */
export function makeElement(input: ElementInput): Element {
  const style = { ...defaultStyle, ...useStore.getState().style, ...styleFor(input.type), ...input.style }
  return {
    id: newId(), x: 0, y: 0, angle: 0, groupIds: [], locked: false, frameId: null,
    ...blank[input.type](), ...input, style,
  } as Element
}

export function addElements(inputs: ElementInput[], select = true): string[] {
  const made = inputs.map(makeElement)
  change((s) => ({ elements: [...s.elements, ...made] }))
  const ids = made.map((e) => e.id)
  if (select) setSelection(ids)
  return ids
}

/** Shallow-merges each patch; `style` merges one level deeper. id and type cannot change. */
export function updateElements(patches: Record<string, ElementPatch>) {
  change((s) => ({
    elements: s.elements.map((e) => {
      const p = patches[e.id]
      return p ? ({ ...e, ...p, id: e.id, type: e.type, style: { ...e.style, ...p.style } } as Element) : e
    }),
  }))
}

export function deleteElements(ids: string[]) {
  const gone = new Set(ids)
  change((s) => ({
    elements: s.elements.filter((e) => !gone.has(e.id)).map((e) => {
      let next = e
      if (next.frameId && gone.has(next.frameId)) next = { ...next, frameId: null }
      if (next.type === 'line' || next.type === 'arrow') {
        if (next.start && gone.has(next.start.elementId)) next = { ...next, start: null }
        if (next.end && gone.has(next.end.elementId)) next = { ...next, end: null }
      }
      return next
    }),
  }))
  setSelection(useStore.getState().selection.filter((id) => !gone.has(id)))
}

/** Adds an arrow bound to both elements. The canvas resolves its geometry from the bindings. */
export function connect(fromId: string, toId: string, opts: Partial<Omit<LineElement, 'type' | 'style' | 'start' | 'end'>> & { fromPort?: string; toPort?: string } = {}): string {
  const { fromPort, toPort, ...rest } = opts
  if (!byId(fromId) || !byId(toId)) throw new Error(`connect: unknown element ${byId(fromId) ? toId : fromId}`)
  return addElements([{
    type: 'arrow', ...rest,
    start: { elementId: fromId, anchor: [0.5, 0.5], portId: fromPort },
    end: { elementId: toId, anchor: [0.5, 0.5], portId: toPort },
  }], false)[0]
}

/** Deep copies with fresh ids, remapping groups, frames and bindings that stay inside the set. */
export function cloneElements(source: Element[], dx = 0, dy = 0): Element[] {
  const ids = new Map(source.map((e) => [e.id, newId()]))
  const groups = new Map<string, string>()
  const group = (g: string) => groups.get(g) ?? (groups.set(g, newId()), groups.get(g)!)
  return structuredClone(source).map((e) => {
    e.id = ids.get(e.id)!
    e.x += dx
    e.y += dy
    e.groupIds = e.groupIds.map(group)
    e.frameId = e.frameId ? ids.get(e.frameId) ?? e.frameId : null
    if (e.type === 'line' || e.type === 'arrow') {
      for (const end of ['start', 'end'] as const) {
        const b = e[end]
        const target = b && ids.get(b.elementId)
        e[end] = b && target ? { ...b, elementId: target } : null
      }
    }
    return e
  })
}

export function reorder(ids: string[], to: 'front' | 'back' | 'forward' | 'backward') {
  const move = new Set(ids)
  change((s) => {
    const picked = s.elements.filter((e) => move.has(e.id))
    const rest = s.elements.filter((e) => !move.has(e.id))
    if (!picked.length) return {}
    if (to === 'front') return { elements: [...rest, ...picked] }
    if (to === 'back') return { elements: [...picked, ...rest] }
    const out = [...s.elements]
    if (to === 'forward') {
      for (let i = out.length - 2; i >= 0; i--)
        if (move.has(out[i].id) && !move.has(out[i + 1].id)) [out[i], out[i + 1]] = [out[i + 1], out[i]]
    } else {
      for (let i = 1; i < out.length; i++)
        if (move.has(out[i].id) && !move.has(out[i - 1].id)) [out[i], out[i - 1]] = [out[i - 1], out[i]]
    }
    return { elements: out }
  })
}

export function groupElements(ids: string[]) {
  const g = newId()
  updateElements(Object.fromEntries(elements().filter((e) => ids.includes(e.id)).map((e) => [e.id, { groupIds: [...e.groupIds, g] }])))
}
export function ungroupElements(ids: string[]) {
  updateElements(Object.fromEntries(elements().filter((e) => ids.includes(e.id) && e.groupIds.length).map((e) => [e.id, { groupIds: e.groupIds.slice(0, -1) }])))
}

/** Inserts a catalog item or template centered on a world point. Ids are remapped, so it can be repeated. */
export function insertAt(inputs: ElementInput[], center: { x: number; y: number }): string[] {
  const made = inputs.map((input) => {
    const e = makeElement(input)
    return { ...e, style: { ...defaultStyle, ...styleFor(input.type), ...input.style } }
  })
  if (!made.length) return []
  const boxes = made.filter((e) => e.w || e.h)
  const of = boxes.length ? boxes : made
  const x0 = Math.min(...of.map((e) => e.x)), x1 = Math.max(...of.map((e) => e.x + e.w))
  const y0 = Math.min(...of.map((e) => e.y)), y1 = Math.max(...of.map((e) => e.y + e.h))
  const copies = cloneElements(made, Math.round(center.x - (x0 + x1) / 2), Math.round(center.y - (y0 + y1) / 2))
  change((s) => ({ elements: [...s.elements, ...copies] }))
  const ids = copies.map((e) => e.id)
  setSelection(ids)
  return ids
}
