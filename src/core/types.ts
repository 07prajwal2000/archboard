/** The document model. Everything here must stay plain JSON: it is the file format. */

export const FILE_VERSION = 1

export type Point = [x: number, y: number]
export interface Box { x: number; y: number; w: number; h: number }

export interface Style {
  /** 'auto' resolves to the theme's foreground, 'none' hides it, anything else is a CSS color. */
  stroke: string
  fill: string
  strokeWidth: number
  dash: 'solid' | 'dashed' | 'dotted'
  opacity: number // 0..1
  radius: number
  fontSize: number
  font: 'sans' | 'mono'
  align: 'left' | 'center' | 'right'
}

interface Base extends Box {
  id: string
  style: Style
  /** Radians, clockwise, about the center of the box. */
  angle: number
  /** Outermost group last. */
  groupIds: string[]
  locked: boolean
  /** Frame that contains this element. */
  frameId: string | null
}

export interface ShapeElement extends Base { type: 'rect' | 'ellipse' | 'diamond' | 'note'; text: string }
export interface TextElement extends Base { type: 'text'; text: string; autoWidth: boolean }
export interface DrawElement extends Base { type: 'draw'; points: Point[]; pressures: number[] }
/** `mermaid` is the diagram source the picture was rendered from. */
export interface ImageElement extends Base { type: 'image'; fileId: string; mermaid?: string }
export interface FrameElement extends Base { type: 'frame'; name: string }

export type ArrowHead = 'none' | 'arrow' | 'triangle' | 'dot' | 'diamond' | 'one' | 'many' | 'zero-one' | 'zero-many'
export interface Binding {
  elementId: string
  /** Attach point as a 0..1 fraction of the target's box. Ignored when portId resolves. */
  anchor: Point
  /** Row-level attach point, e.g. a table column id. See ShapeDef.ports. */
  portId?: string
}
export interface LineElement extends Base {
  type: 'line' | 'arrow'
  /** Relative to x,y. At least two. First and last are recomputed while bound. */
  points: Point[]
  routing: 'straight' | 'elbow' | 'curve'
  start: Binding | null
  end: Binding | null
  startHead: ArrowHead
  endHead: ArrowHead
  text: string
}

/** A system-design component: service, queue, LLM, vector store... `kind` keys into the node catalog. */
export interface NodeElement extends Base {
  type: 'node'
  kind: string
  text: string
  subtitle: string
  /** Icon id ('lucide:database', 'si:postgresql', 'file:<fileId>'). Null uses the kind's icon. */
  icon: string | null
  /** Free-form spec fields, e.g. { model, temperature } for an LLM. */
  props: Record<string, string>
}

export interface Column {
  id: string
  name: string
  dataType: string
  pk: boolean
  fk: boolean
  unique: boolean
  nullable: boolean
}
export interface TableElement extends Base { type: 'table'; name: string; columns: Column[] }

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'WS'
export interface Endpoint {
  id: string
  method: HttpMethod
  path: string
  summary: string
  request: string
  response: string
}
export interface ApiElement extends Base { type: 'api'; name: string; baseUrl: string; endpoints: Endpoint[] }

/** Frontend wireframe block. `kind` keys into the wireframe catalog: button, input, navbar, browser... */
export interface UiElement extends Base { type: 'ui'; kind: string; text: string; props: Record<string, string> }

export type Element =
  | ShapeElement | TextElement | DrawElement | ImageElement | FrameElement
  | LineElement | NodeElement | TableElement | ApiElement | UiElement
export type ElementType = Element['type']

export interface Viewport { x: number; y: number; zoom: number } // screen = (world + {x,y}) * zoom

export interface FileEntry { name: string; mime: string; dataUrl: string }

export interface Doc {
  version: number
  id: string
  name: string
  createdAt: number
  updatedAt: number
  /** Array order is z-order, back to front. */
  elements: Element[]
  /** Dropped images and custom icons, base64 data URLs. */
  files: Record<string, FileEntry>
  viewport: Viewport
}

export type Tool =
  | 'select' | 'hand' | 'rect' | 'ellipse' | 'diamond' | 'note' | 'arrow' | 'line' | 'draw'
  | 'text' | 'frame' | 'eraser' | 'laser'
