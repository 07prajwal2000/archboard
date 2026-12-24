/** Tool calls in plain words: what one would change, for the approval card, and what one did, for its line. */
import { useStore } from '../core/store'
import type { Element } from '../core/types'
import { catalog } from '../shapes'
import { labelOf } from './history'

export interface Call {
  name: string; input: unknown; output?: unknown
  /** Set for a tool of an MCP server. */
  external?: External
}
export interface External { server: string; tool: string }

/** Which server and tool a chat's tool call belongs to; nothing for a built-in one. */
export function externalOf(part: { toolMetadata?: unknown }): External | undefined {
  const m = part.toolMetadata as Partial<External> | undefined
  return m?.server && m.tool ? { server: m.server, tool: m.tool } : undefined
}
export interface Change {
  text: string
  /** Existing elements it touches, highlighted on hover. */
  ids: string[]
  danger?: boolean
}

type Args = Record<string, unknown>
const list = (v: unknown): Args[] => (Array.isArray(v) ? (v as Args[]) : [])
const catalogName = (id: unknown) => catalog.find((c) => c.id === id)?.label
const newName = (e: Args) => String(e.text || e.label || e.name || catalogName(e.catalog) || e.kind || e.type || 'element')
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export function describeChanges(calls: Call[]): Change[] {
  const existing = new Map(useStore.getState().doc.elements.map((e) => [e.id, e]))
  const added = new Map<string, string>()
  for (const call of calls) {
    if (call.name !== 'add_elements') continue
    for (const e of list((call.input as Args)?.elements)) if (e.id) added.set(String(e.id), newName(e))
  }
  const nameOf = (e: Element): string => {
    if ((e.type === 'arrow' || e.type === 'line') && !e.text) return `arrow ${ref(e.start?.elementId)} to ${ref(e.end?.elementId)}`
    return labelOf(e)
  }
  const ref = (id: unknown): string => {
    const e = existing.get(String(id))
    return e ? nameOf(e) : added.get(String(id)) ?? (id ? String(id) : 'nothing')
  }
  const known = (...ids: unknown[]) => ids.map(String).filter((id) => existing.has(id))
  // In a new arrow, an id that this batch also adds means the new element.
  const end = (id: unknown) => added.get(String(id)) ?? ref(id)

  return calls.flatMap(({ name, input }): Change[] => {
    const a = (input ?? {}) as Args
    switch (name) {
      case 'add_elements':
        return list(a.elements).map((e) => {
          if (e.type === 'arrow' || e.type === 'line') {
            const note = e.text ? ` (${String(e.text)})` : ''
            return { text: `Connect ${end(e.from)} to ${end(e.to)}${note}`, ids: known(e.from, e.to).filter((id) => !added.has(id)) }
          }
          const kind = e.type === 'frame' || e.type === 'note' || e.type === 'table' || e.type === 'api' ? `${e.type} ` : ''
          return { text: `Add ${kind}${newName(e).slice(0, 80)}`, ids: [] }
        })
      case 'update_elements':
        return list(a.updates).map((u) => {
          const what = Object.keys(u).filter((k) => k !== 'id')
          const moved = what.every((k) => k === 'x' || k === 'y')
          return { text: moved ? `Move ${ref(u.id)}` : `Change ${ref(u.id)}: ${what.join(', ')}`, ids: known(u.id) }
        })
      case 'delete_elements': {
        const ids = known(...(Array.isArray(a.ids) ? a.ids : []))
        return [{ text: `Delete ${count(ids.length, 'object')}: ${ids.map(ref).join(', ')}`, ids, danger: true }]
      }
      case 'connect':
        return [{ text: `Connect ${ref(a.fromId)} to ${ref(a.toId)}${a.text ? ` (${String(a.text)})` : ''}`, ids: known(a.fromId, a.toId) }]
      case 'insert_catalog_item':
        return [{ text: `Add ${catalogName(a.id) ?? String(a.id)}`, ids: [] }]
      case 'insert_cloud_icon':
        return [{ text: `Add ${String(a.cloud).toUpperCase()} icon ${String(a.id)}`, ids: [] }]
      case 'draw_mermaid':
        return [{ text: a.id ? 'Redraw the Mermaid diagram' : 'Add a Mermaid diagram', ids: known(a.id) }]
      case 'auto_layout': {
        const ids = Array.isArray(a.ids) ? known(...a.ids) : [...existing.keys()]
        return [{ text: `Rearrange ${count(ids.length, 'object')}`, ids }]
      }
      case 'import_sql':
        return [{ text: 'Import SQL as tables', ids: [] }]
      case 'import_openapi':
        return [{ text: 'Import OpenAPI as API blocks', ids: [] }]
      default:
        return [{ text: name.replaceAll('_', ' '), ids: [] }]
    }
  })
}

const DOING: Record<string, [doing: string, done: string]> = {
  describe_document: ['Reading the canvas', 'Read the canvas'],
  list_catalog: ['Looking through components', 'Looked through components'],
  read_recipe: ['Reading a recipe', 'Read a recipe'],
  search_cloud_icons: ['Searching cloud icons', 'Searched cloud icons'],
  zoom_to_fit: ['Zooming', 'Zoomed to fit'],
  export_sql: ['Exporting SQL', 'Exported SQL'],
  export_openapi: ['Exporting OpenAPI', 'Exported OpenAPI'],
  add_elements: ['Adding elements', 'Added elements'],
  update_elements: ['Updating elements', 'Updated elements'],
  delete_elements: ['Deleting elements', 'Deleted elements'],
  connect: ['Connecting', 'Connected two elements'],
  auto_layout: ['Rearranging', 'Rearranged the diagram'],
  draw_mermaid: ['Drawing a Mermaid diagram', 'Drew a Mermaid diagram'],
  insert_catalog_item: ['Adding a component', 'Added a component'],
  insert_cloud_icon: ['Adding a cloud icon', 'Added a cloud icon'],
  import_sql: ['Importing SQL', 'Imported SQL'],
  import_openapi: ['Importing OpenAPI', 'Imported OpenAPI'],
}

export function toolLine(name: string, state: string, input: unknown, output: unknown, external?: External): string {
  const [doing, done] = external
    ? [`Calling ${external.server}: ${external.tool}`, `Called ${external.server}: ${external.tool}`]
    : DOING[name] ?? [name, name]
  if (state === 'output-error') return `${doing}: failed`
  if (state === 'output-denied' || state === 'approval-responded') return state === 'output-denied' ? `${doing}: rejected` : doing
  if (state === 'approval-requested') return `${doing}: waiting for approval`
  if (state !== 'output-available') return `${doing}…`
  const o = (output ?? {}) as Args, a = (input ?? {}) as Args
  const n = (o.added ?? o.updated ?? o.deleted) as unknown[] | undefined
  if (name === 'add_elements' && n) return `Added ${count(n.length, 'element')}`
  if (name === 'update_elements' && n) return `Updated ${count(n.length, 'element')}`
  if (name === 'delete_elements' && n) return `Deleted ${count(n.length, 'element')}`
  if (name === 'read_recipe') return `Read the ${String(a.name)} recipe`
  return done
}
