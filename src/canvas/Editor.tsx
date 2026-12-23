/** In-place editing, laid over the canvas in world units and scaled with it. */
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { updateElements } from '../core/commands'
import { useStore } from '../core/store'
import type { Element } from '../core/types'
import { defOf, fit, isLine, labelOf, textField, textOf, type Label } from './box'
import { finishEdit, openEdit } from './edit'
import { centerOf } from './geometry'
import { textColor } from './render'
import { lineLabel } from './route'
import { indexOf, routeOf } from './scene'

export function Editor({ onClose }: { onClose: () => void }) {
  const el = useStore((s) => (s.editing ? indexOf(s.doc.elements).get(s.editing) : undefined))
  // Bound elements can move while a label is edited, so follow every change.
  useStore((s) => (s.editing ? s.doc.elements : null))
  const { x, y, zoom } = useStore((s) => s.doc.viewport)
  if (!el) return null
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, transformOrigin: '0 0', transform: `scale(${zoom}) translate(${x}px, ${y}px)` }}>
      <Session key={el.id} el={el} zoom={zoom} onClose={onClose} />
    </div>
  )
}

function Session({ el, zoom, onClose }: { el: Element; zoom: number; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), Form = defOf(el)?.Editor
  useLayoutEffect(() => {
    openEdit(el.id)
    return finishEdit
  }, [])
  // After the field is gone from the page: keyboard work goes on where it was, unless focus went somewhere else.
  useEffect(() => () => {
    if (document.activeElement === document.body) onClose()
  }, [])
  if (!Form) return <TextEditor el={el} />
  const f = fit(el)
  return (
    <div
      ref={box}
      style={{
        position: 'absolute', left: f.x, top: f.y, width: 'max-content', minWidth: f.w, userSelect: 'text',
        // Forms stay usable when zoomed far out.
        transform: `rotate(${f.angle}rad) scale(${Math.max(1, 0.8 / zoom)})`, transformOrigin: f.angle ? `${f.w / 2}px ${f.h / 2}px` : '0 0',
      }}
      onBlur={(e) => {
        // No related target means a row was removed or the window lost focus, not that the user went elsewhere.
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) finishEdit()
      }}
    >
      <Form el={el} onDone={finishEdit} />
    </div>
  )
}

function TextEditor({ el }: { el: Element }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    ref.current!.focus({ preventScroll: true })
    ref.current!.select()
  }, [])
  const line = isLine(el), field = textField(el)
  let label: Label
  if (line) {
    const { mid } = routeOf(el), t = lineLabel(el, mid)
    label = { ...t, x: mid[0] - t.maxWidth / 2 }
  } else label = labelOf(el)!
  if (!field) return null
  const { style: s, lh } = label, f = fit(el), c = centerOf(f)
  // Free text grows with its content instead of wrapping. The caret needs a little spare room, on the side the text is not aligned to.
  const free = (el.type === 'text' && el.autoWidth) || el.type === 'frame', spare = free ? 2 : 0
  const before = label.align === 'left' ? 0 : label.align === 'right' ? spare : spare / 2
  const css: CSSProperties = {
    position: 'absolute', left: label.x - before, top: label.y, width: label.maxWidth + spare, height: Math.max(label.h, lh),
    margin: 0, padding: 0, border: 0, outline: 'none', resize: 'none', overflow: 'hidden', background: 'transparent',
    font: `${s.fontSize}px / ${lh}px var(--font-${s.font})`, textAlign: label.align, color: el.type === 'frame' ? 'var(--color-ink)' : textColor(s),
    whiteSpace: free ? 'pre' : 'pre-wrap', overflowWrap: 'break-word', textRendering: 'geometricPrecision', letterSpacing: 'normal',
    transform: el.angle && !line ? `rotate(${el.angle}rad)` : undefined, transformOrigin: `${c[0] - label.x + before}px ${c[1] - label.y}px`,
  }
  return (
    <textarea
      ref={ref} style={css} value={textOf(el)} rows={1} spellCheck={false} aria-label={el.type === 'frame' ? 'Frame name' : 'Text'}
      onChange={(e) => {
        const text = el.type === 'frame' ? e.target.value.replaceAll('\n', ' ') : e.target.value
        const next = { ...el, [field]: text } as Element, w = fit(next).w - f.w
        // Centered and right-aligned free text grows away from its anchor.
        const x = el.type === 'text' && el.autoWidth ? el.x - (s.align === 'center' ? w / 2 : s.align === 'right' ? w : 0) : el.x
        updateElements({ [el.id]: { [field]: text, x } })
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey || el.type === 'frame'))) {
          e.preventDefault()
          e.stopPropagation()
          finishEdit()
        }
      }}
      // Losing the whole window leaves the field active; only a real move of focus ends the session.
      onBlur={(e) => { if (document.activeElement !== e.target) finishEdit() }}
    />
  )
}
