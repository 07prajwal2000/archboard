/** Starting and ending in-place editing. One editing session is one undo step. */
import { addElements, byId, deleteElements, updateElements } from '../core/commands'
import { beginGesture, cancelGesture, commitGesture, useStore } from '../core/store'
import type { Point } from '../core/types'
import { fit } from './box'
import { adopt, canEdit } from './scene'
import { lineHeight } from './text'

/** Element whose session still has to be closed. */
let open: string | null = null

export function startEdit(id: string) {
  const e = byId(id)
  if (!e || !canEdit(e)) return
  finishEdit()
  // A diagram's source is edited in a dialog owned by ui, which canvas cannot import.
  if (e.type === 'image') return void window.dispatchEvent(new CustomEvent('archboard:mermaid', { detail: id }))
  useStore.setState({ editing: id, selection: [id] })
  openEdit(id)
}

/** Also called when the ui or an agent sets `editing` directly. */
export function openEdit(id: string) {
  if (open === id) return
  open = id
  beginGesture()
}

/** Safe to call at any time; does nothing unless a session is open. */
export function finishEdit() {
  const id = open
  open = null
  if (id) {
    const { gesture } = useStore.getState(), e = byId(id)
    // A text element without text is invisible: take it away, without a history entry if it was only just made.
    if (e?.type === 'text' && !e.text.trim()) {
      if (gesture && !gesture.elements.some((o) => o.id === id)) cancelGesture()
      else {
        deleteElements([id])
        commitGesture()
      }
      useStore.setState({ selection: [] })
    } else {
      if (e) {
        const f = fit(e)
        if (f !== e) updateElements({ [id]: { w: f.w, h: f.h } })
        adopt([id])
      }
      commitGesture()
    }
  }
  if (useStore.getState().editing) useStore.setState({ editing: null })
}

export function createText([x, y]: Point, text = '') {
  finishEdit()
  beginGesture()
  const size = useStore.getState().style.fontSize
  // Free text grows to the right of the click; the default 'center' is meant for shapes.
  const [id] = addElements([{ type: 'text', x, y: y - lineHeight(size) / 2, text, style: { align: 'left' } }])
  if (text) {
    const f = fit(byId(id)!)
    updateElements({ [id]: { w: f.w, h: f.h } })
    adopt([id])
    commitGesture()
  } else {
    useStore.setState({ tool: 'select' })
    startEdit(id)
  }
}
