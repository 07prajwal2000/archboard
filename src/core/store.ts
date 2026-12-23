import { create } from 'zustand'
import { FILE_VERSION, type Doc, type Element, type FileEntry, type Style, type Tool, type Viewport } from './types'

export const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 12)

export const defaultStyle: Style = {
  stroke: 'auto', fill: 'none', strokeWidth: 1.5, dash: 'solid', opacity: 1,
  radius: 6, fontSize: 14, font: 'sans', align: 'center',
}

export const emptyDoc = (name = 'Untitled'): Doc => ({
  version: FILE_VERSION, id: newId(), name, createdAt: Date.now(), updatedAt: Date.now(),
  elements: [], files: {}, viewport: { x: 0, y: 0, zoom: 1 },
})

/** Undo restores content only; the viewport is deliberately not part of history. */
type Snapshot = Pick<Doc, 'elements' | 'files' | 'name'>
const snap = ({ elements, files, name }: Doc): Snapshot => ({ elements, files, name })
const same = (a: Snapshot, b: Snapshot) => a.elements === b.elements && a.files === b.files && a.name === b.name

export interface State {
  doc: Doc
  selection: string[]
  /** Element whose text/rows are being edited in place. */
  editing: string | null
  tool: Tool
  toolLocked: boolean
  /** Style applied to newly created elements. */
  style: Style
  theme: 'light' | 'dark'
  grid: boolean
  snap: boolean
  past: Snapshot[]
  future: Snapshot[]
  /** Set while a gesture is open; everything until commit is one undo step. */
  gesture: Snapshot | null
}

const initialTheme: 'light' | 'dark' =
  typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'

export const useStore = create<State>()(() => ({
  doc: emptyDoc(), selection: [], editing: null, tool: 'select', toolLocked: false,
  style: defaultStyle, theme: initialTheme, grid: true, snap: true,
  past: [], future: [], gesture: null,
}))

const get = useStore.getState
const set = useStore.setState
const HISTORY_LIMIT = 200

/** The only way to change content. Treat elements as immutable: return new objects for what changed. */
export function change(fn: (s: Snapshot) => Partial<Snapshot>) {
  const { doc, past, gesture } = get()
  const before = snap(doc)
  const next = { ...before, ...fn(before) }
  if (same(before, next)) return
  set({
    doc: { ...doc, ...next, updatedAt: Date.now() },
    ...(gesture ? {} : { past: [...past, before].slice(-HISTORY_LIMIT), future: [] }),
  })
}

export function beginGesture() {
  if (!get().gesture) set({ gesture: snap(get().doc) })
}
export function commitGesture() {
  const { gesture, doc, past } = get()
  if (!gesture) return
  set(same(gesture, snap(doc))
    ? { gesture: null }
    : { gesture: null, past: [...past, gesture].slice(-HISTORY_LIMIT), future: [] })
}
export function cancelGesture() {
  const { gesture, doc } = get()
  if (gesture) set({ gesture: null, doc: { ...doc, ...gesture } })
}

const existing = (ids: string[], elements: Element[]) => {
  const have = new Set(elements.map((e) => e.id))
  return ids.filter((id) => have.has(id))
}

export function undo() {
  cancelGesture()
  const { past, future, doc, selection } = get()
  const prev = past.at(-1)
  if (!prev) return
  set({ doc: { ...doc, ...prev, updatedAt: Date.now() }, past: past.slice(0, -1), future: [...future, snap(doc)],
    selection: existing(selection, prev.elements), editing: null })
}
export function redo() {
  cancelGesture()
  const { past, future, doc, selection } = get()
  const next = future.at(-1)
  if (!next) return
  set({ doc: { ...doc, ...next, updatedAt: Date.now() }, future: future.slice(0, -1), past: [...past, snap(doc)],
    selection: existing(selection, next.elements), editing: null })
}

export function loadDoc(doc: Doc) {
  set({ doc, selection: [], editing: null, tool: 'select', past: [], future: [], gesture: null })
}
export const setViewport = (viewport: Viewport) => set({ doc: { ...get().doc, viewport } })
export const setSelection = (selection: string[]) => set({ selection })
export const setTool = (tool: Tool) =>
  set({ tool, editing: null, ...(tool === 'select' || tool === 'hand' ? {} : { selection: [] }) })

export function addFile(file: FileEntry): string {
  const id = newId()
  change((s) => ({ files: { ...s.files, [id]: file } }))
  return id
}
