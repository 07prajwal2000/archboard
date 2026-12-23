/** Copy, cut and paste. Elements travel as JSON text so they also paste into other tabs, chats and files. */
import { cloneElements } from '../core/commands'
import { beginGesture, change, commitGesture, emptyDoc, setSelection, useStore } from '../core/store'
import type { Doc, FileEntry, Point } from '../core/types'
import { openFiles, parseDoc } from '../io'
import { centerOf } from './geometry'
import { createText, finishEdit } from './edit'
import { lastPointer } from './gestures'
import { adopt, bake, boundsOf, removeElements, withChildren } from './scene'
import { canvasApi, toWorldPoint } from './view'

const KIND = 'archboard/elements'

/** The selection as clipboard text, or null when there is none. */
export function copyText(): string | null {
  const { selection, doc } = useStore.getState()
  if (!selection.length) return null
  const elements = bake(withChildren(selection)), files: Record<string, FileEntry> = {}
  for (const e of elements) {
    const id = e.type === 'image' ? e.fileId : e.type === 'node' && e.icon?.startsWith('file:') ? e.icon.slice(5) : null
    if (id && doc.files[id]) files[id] = doc.files[id]
  }
  return JSON.stringify({ type: KIND, elements, files })
}
export const deleteSelection = () => {
  const { selection, doc } = useStore.getState(), ids = new Set(selection)
  removeElements(doc.elements.filter((e) => ids.has(e.id) && !e.locked).map((e) => e.id))
}

function pastePoint(): Point {
  const p = lastPointer(), c = canvasApi.center()
  return p ? toWorldPoint(p.x, p.y) : [c.x, c.y]
}

const openAt = (files: File[], [x, y]: Point) => openFiles(files, { x, y })
/** Design tools and code editors copy an SVG as its source. */
const isSvg = (text: string) => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg[\s>]/i.test(text) && /<\/svg>\s*$/i.test(text)

export function pasteText(text: string, at = pastePoint()) {
  finishEdit()
  if (isSvg(text)) return void openAt([new File([text], 'pasted.svg', { type: 'image/svg+xml' })], at)
  let doc: Doc | null = null
  if (text.trimStart().startsWith('{')) {
    try {
      const data = JSON.parse(text)
      // The clipboard is as untrusted as any file, so it goes through the same parser.
      if (data?.type === KIND) doc = parseDoc({ ...emptyDoc(), elements: data.elements, files: data.files })
    } catch { /* not ours: paste it as text */ }
  }
  if (!doc) {
    if (text.trim()) createText(at, text.replaceAll('\r', '').replaceAll('\t', '    ').trimEnd())
    return
  }
  if (!doc.elements.length) return
  const c = centerOf(boundsOf(doc.elements)), { files } = doc
  // Whole grid steps keep the pasted copy aligned with its source.
  const copies = cloneElements(doc.elements, Math.round((at[0] - c[0]) / 10) * 10, Math.round((at[1] - c[1]) / 10) * 10)
  beginGesture()
  change((s) => ({ elements: [...s.elements, ...copies], files: Object.keys(files).length ? { ...files, ...s.files } : s.files }))
  adopt(copies.map((e) => e.id))
  commitGesture()
  useStore.setState({ tool: 'select' })
  setSelection(copies.map((e) => e.id))
}

export function pasteData(data: DataTransfer): boolean {
  const text = data.getData('text/plain'), files = [...data.files]
  // Office apps put a picture next to copied text; the text is what was meant.
  if (text) pasteText(text)
  else if (files.length) void openAt(files, pastePoint())
  else return false
  return true
}

const notice = (message: string) => window.dispatchEvent(new CustomEvent('archboard:notice', { detail: { message } }))

/** Copy and cut from a menu. Cut removes nothing unless the copy is really on the clipboard. */
export async function copyFromMenu(cut = false) {
  const text = copyText()
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    if (cut) deleteSelection()
  } catch {
    notice('The browser blocked access to the clipboard. Use the keyboard shortcut instead.')
  }
}

/** From a menu there is no paste event, so ask the browser. It may show a permission prompt. */
export async function pasteFromMenu() {
  // Taken now: by the time the browser answers, the pointer has moved on from where the menu was opened.
  const at = pastePoint()
  try {
    const items = await navigator.clipboard.read(), files: File[] = []
    for (const item of items) {
      if (item.types.includes('text/plain')) {
        const text = await (await item.getType('text/plain')).text()
        if (text) return pasteText(text, at)
      }
      const type = item.types.find((t) => t === 'image/svg+xml') ?? item.types.find((t) => t.startsWith('image/'))
      if (type) files.push(new File([await item.getType(type)], `pasted.${type.slice(6).split('+')[0]}`, { type }))
    }
    if (files.length) await openAt(files, at)
    else notice('There is nothing on the clipboard that can be pasted here.')
  } catch {
    notice('The browser blocked access to the clipboard. Use the keyboard shortcut instead.')
  }
}
