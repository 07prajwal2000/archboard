/** Puts Mermaid source on the canvas as a picture. Shared by the editor dialog and the agent tool. */
import { adopt, boundsOf, canvasApi } from '../canvas'
import { byId, elements, makeElement, updateElements } from '../core/commands'
import { addFile, beginGesture, change, commitGesture, setSelection, useStore } from '../core/store'
import { getImageDimensions } from './images'
import { renderMermaid } from './mermaid'

/** The asked for spot, or below everything when a diagram this size would cover something there. */
function freeCenter(w: number, h: number, c = canvasApi.center()) {
  const covered = elements().some((e) => {
    const b = boundsOf([e])
    return b.x < c.x + w / 2 && c.x - w / 2 < b.x + b.w && b.y < c.y + h / 2 && c.y - h / 2 < b.y + b.h
  })
  if (!covered) return { ...c, moved: false }
  const all = boundsOf(elements())
  return { x: c.x, y: all.y + all.h + 80 + h / 2, moved: true }
}

/** Draws a new diagram, or redraws the one with `id`. Throws, changing nothing, when the source does not parse. */
export async function putDiagram(id: string | null, source: string, at?: { x: number; y: number }): Promise<string> {
  const docId = useStore.getState().doc.id
  const out = await renderMermaid(source)
  const before = id ? byId(id) : undefined
  const old = before?.type === 'image' ? useStore.getState().doc.files[before.fileId] : undefined
  const was = old && await getImageDimensions(old)
  if (useStore.getState().doc.id !== docId) throw new Error('The canvas changed. Nothing was drawn.')
  const el = id ? byId(id) : undefined
  if (id && (el?.type !== 'image' || el.mermaid === undefined || el.locked)) throw new Error(`No unlocked Mermaid diagram with id "${id}".`)

  const center = el ? undefined : freeCenter(out.w, out.h, at)
  beginGesture()
  const fileId = addFile(out.file)
  let drawn: string
  if (el?.type === 'image') {
    // Keep the scale the diagram was resized to, so that its text stays the same size.
    const k = was ? el.w / was.w : 1
    updateElements({ [el.id]: { fileId, mermaid: source, w: out.w * k, h: out.h * k } })
    // Each version is a new file, since a duplicate may still show the old one.
    change((s) => {
      if (s.elements.some((e) => e.type === 'image' && e.fileId === el.fileId)) return {}
      const { [el.fileId]: _, ...files } = s.files
      return { files }
    })
    drawn = el.id
  } else {
    const c = center!
    const made = makeElement({ type: 'image', fileId, mermaid: source, x: Math.round(c.x - out.w / 2), y: Math.round(c.y - out.h / 2), w: out.w, h: out.h })
    change((s) => ({ elements: [...s.elements, made] }))
    setSelection([made.id])
    drawn = made.id
  }
  adopt([drawn])
  commitGesture()
  if (center?.moved) canvasApi.zoomToFit()
  return drawn
}
