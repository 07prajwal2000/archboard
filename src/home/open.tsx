/** Everything that needs the editor's code. Loaded on demand; importing it starts nothing. */
import { flushSync } from 'react-dom'
import type { Root } from 'react-dom/client'
import { canvasApi, fitViewport } from '../canvas'
import { insertAt } from '../core/commands'
import { emptyDoc, setSelection } from '../core/store'
import type { Doc } from '../core/types'
import { boot, createDoc, flushSave, openFileHandle, openFiles } from '../io'
import { templates } from '../shapes'
import { App } from '../ui'
import { SHOWCASE } from './content'

/** What to open. Without one the address says it (`?c=`, `?url=`). */
export type Start = 'new' | { id: string } | { template: string } | { file: File | Handle }
export type Handle = Parameters<typeof openFileHandle>[0]

export const save = flushSave
export { hasUnsavedWork, saveFailure } from '../io'

/** Shows the editor. A canvas is created before `boot`, which then opens it by its address, one step after Home in the history. */
export async function openEditor(root: Root, start?: Start) {
  // Synchronously, so that the app already listens when opening reports a problem.
  flushSync(() => root.render(<App />))
  if (start === 'new') await createDoc()
  else if (start && 'id' in start) history.pushState(null, '', `?c=${encodeURIComponent(start.id)}`)
  else if (start && 'template' in start && start.template === SHOWCASE) {
    const { default: doc } = await import('../../examples/coding-agent-platform.archboard.json')
    // A copy: opening it twice must not lead back to the first one's changes.
    const { id, createdAt, updatedAt } = emptyDoc()
    const { elements } = doc as unknown as Doc
    await createDoc({ ...(doc as unknown as Doc), id, createdAt, updatedAt, viewport: fitViewport(elements) })
  } else if (start && 'template' in start) {
    const template = templates.find((t) => t.id === start.template)
    await createDoc(emptyDoc(template?.label))
    await boot()
    if (!template) return
    insertAt(template.create(), { x: 0, y: 0 })
    setSelection([])
    canvasApi.zoomToFit()
  } else if (start) await openFile(start.file)
  await boot()
}

async function openFile(source: File | Handle) {
  const file = source instanceof File ? source : await source.getFile()
  if (file.type.startsWith('image/')) {
    await createDoc()
    await boot()
    await openFiles([file])
    canvasApi.zoomToFit()
    return
  }
  // The handle keeps the canvas linked to the file on disk.
  await (source instanceof File ? openFiles([source]) : openFileHandle(source))
  // Not a canvas: the app says so and shows the last one instead. That still belongs one step after Home.
  if (!new URLSearchParams(location.search).has('c')) history.pushState(null, '', location.pathname)
}
