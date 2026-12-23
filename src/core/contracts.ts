/** Interfaces between modules. Each is implemented by exactly the folder named in its comment. */
import type { ComponentType, ReactNode } from 'react'
import type { ElementInput } from './commands'
import type { Box, Element, ElementType } from './types'

/** src/shapes: how a structured element (node, table, api, ui) draws, measures and edits itself. */
export interface ShapeDef<E extends Element = Element> {
  /** SVG content in local coordinates: 0,0 is the element's top left. Rotation is applied outside. */
  Render: ComponentType<{ el: E }>
  /** HTML editor laid over the element in local coordinates while store.editing is its id. */
  Editor?: ComponentType<{ el: E; onDone: () => void }>
  /** Size the content needs. The canvas never lets the element get smaller than this. */
  minSize?: (el: E) => { w: number; h: number }
  /** Row-level attach points: vertical center in local y. Arrows leave from the left or right edge. */
  ports?: (el: E) => { id: string; y: number }[]
}
export type ShapeRegistry = { [T in ElementType]?: ShapeDef<Extract<Element, { type: T }>> }

/** src/shapes: one thing that can be inserted from the library panel or by an agent. */
export interface CatalogItem {
  id: string
  label: string
  category: string
  /** Extra search words. */
  keywords: string[]
  /** Icon id, rendered with <Icon id>. */
  icon: string
  /** Elements positioned relative to 0,0. Bindings may refer to ids set here; insertion remaps them. */
  create: () => ElementInput[]
}

/** src/canvas: imperative view controls. */
export interface CanvasApi {
  zoomTo: (zoom: number) => void
  zoomIn: () => void
  zoomOut: () => void
  zoomToFit: (ids?: string[]) => void
  /** World coordinates of the middle of the visible canvas. */
  center: () => { x: number; y: number }
  screenToWorld: (clientX: number, clientY: number) => { x: number; y: number }
}

/** One user-invokable action. The command palette, shortcuts sheet and key handler read the same list. */
export interface Action {
  id: string
  label: string
  group: 'Tools' | 'Edit' | 'Arrange' | 'View' | 'File' | 'Insert'
  /** e.g. ['mod+d'], ['v', '1']. `mod` is Ctrl, or Cmd on macOS. */
  keys?: string[]
  icon?: ReactNode
  enabled?: () => boolean
  run: () => void
}

export type Bounds = Box
