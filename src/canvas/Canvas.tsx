import { useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import type { CloudId } from '../cloud'
import { insertAt } from '../core/commands'
import { beginGesture, cancelGesture, commitGesture, setSelection, useStore } from '../core/store'
import type { Element, Point, Viewport } from '../core/types'
import { openDataTransfer } from '../io'
import { catalog } from '../shapes'
import { fit, isLine, outline, textOf } from './box'
import { copyText, deleteSelection, pasteData } from './clipboard'
import { finishEdit } from './edit'
import { Editor } from './Editor'
import { centerOf, contains, corners, grow, inBox, overlaps } from './geometry'
import {
  doubleClick, endDrag, GAP, handlesOf, holdSpace, lineHandles, onKeyMods, pointerCancel, pointerDown, pointerMove, pointerUp,
  rotateHandle, selectedLine, selectionBox, toolChanged,
} from './gestures'
import { Laser } from './laser'
import { bleed, ElementView, LineLabel, type ElementViewProps } from './render'
import { layoutLines } from './route'
import { adopt, boundsOne, indexOf, routeOf } from './scene'
import { pan, setView, toScreen, toWorldPoint, useView, viewport, visibleBox, zoomAt } from './view'

const ITEM = 'application/x-archboard-item'
const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.matches('input, textarea, select') || t.isContentEditable)
/** Clipboard and canvas keys stand back while a field or dialog has the user's attention. */
const elsewhere = () => isTyping(document.activeElement) || !!document.querySelector('dialog[open]')

export function Canvas() {
  const root = useRef<HTMLDivElement>(null)
  const cursor = useView((s) => s.cursor)
  /** Tabbed into from another control. Browsers also report focus-visible after any shortcut, which would frame the canvas all day. */
  const [ring, setRing] = useState(false)

  useLayoutEffect(() => {
    const el = root.current!
    const measure = () => {
      const r = el.getBoundingClientRect()
      setView({ left: r.left, top: r.top, w: r.width, h: r.height })
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    const el = root.current!, stop = new AbortController(), { signal } = stop

    // React's wheel listener is passive, which would let the browser zoom the page.
    el.addEventListener('wheel', (e) => {
      e.preventDefault()
      const { left, top } = useView.getState(), unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
      let dx = e.deltaX * unit, dy = e.deltaY * unit
      if (e.ctrlKey || e.metaKey) {
        // Capped so that one notch of a mouse wheel and a pinch both feel right.
        zoomAt(e.clientX - left, e.clientY - top, viewport().zoom * Math.exp(-Math.max(-30, Math.min(30, dy)) * 0.008))
      } else {
        if (e.shiftKey && !dx) [dx, dy] = [dy, 0]
        pan(-dx, -dy)
      }
    }, { passive: false, signal })
    // Safari reports trackpad pinches as its own gesture events.
    let base = 1
    const pinch = (e: Event) => {
      e.preventDefault()
      const g = e as Event & { scale: number; clientX: number; clientY: number }, { left, top } = useView.getState()
      if (e.type === 'gesturestart') base = viewport().zoom
      else zoomAt(g.clientX - left, g.clientY - top, base * g.scale)
    }
    el.addEventListener('gesturestart', pinch, { signal })
    el.addEventListener('gesturechange', pinch, { signal })

    // Capture, so that a drag in progress and the clipboard come before the app's shortcuts.
    window.addEventListener('keydown', (e) => {
      if (elsewhere()) return
      if ((e.key === 'Enter' || e.key === 'Escape') && endDrag(e.key === 'Enter' ? 'finish' : 'cancel')) {
        e.preventDefault()
        e.stopImmediatePropagation()
      } else if (e.key === ' ') {
        // A focused control reached by keyboard keeps its own use of the space bar.
        if (e.target instanceof HTMLElement && e.target !== el && e.target.matches(':focus-visible')) return
        e.preventDefault()
        holdSpace(true)
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && 'cxv'.includes(e.key.toLowerCase())) {
        // Not prevented, only hidden from the shortcut handler: the browser then fires copy, cut or paste below.
        e.stopImmediatePropagation()
      }
      onKeyMods(e)
    }, { capture: true, signal })
    window.addEventListener('keyup', (e) => {
      if (e.key === ' ') holdSpace(false)
      onKeyMods(e)
    }, { signal })
    window.addEventListener('blur', () => holdSpace(false), { signal })

    const copy = (e: ClipboardEvent) => {
      if (elsewhere() || !getSelection()?.isCollapsed) return
      const text = copyText()
      if (!text) return
      e.preventDefault()
      e.clipboardData!.setData('text/plain', text)
      if (e.type === 'cut') deleteSelection()
    }
    window.addEventListener('copy', copy, { signal })
    window.addEventListener('cut', copy, { signal })
    window.addEventListener('paste', (e) => {
      if (!elsewhere() && e.clipboardData && pasteData(e.clipboardData)) e.preventDefault()
    }, { signal })

    const unsubscribe = useStore.subscribe((s, before) => {
      if (s.tool !== before.tool) toolChanged()
      if (s.doc.id !== before.doc.id) setView({ entered: null })
    })
    return () => {
      stop.abort()
      unsubscribe()
      finishEdit()
    }
  }, [])

  return (
    <div
      ref={root} data-canvas tabIndex={0} role="application" aria-label="Canvas. Tab moves between elements, Enter edits, arrow keys move."
      style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', outlineOffset: -2, outlineStyle: ring ? undefined : 'none', touchAction: 'none', userSelect: 'none', background: 'var(--color-canvas)' }}
      onFocus={(e) => setRing(e.target === e.currentTarget && !!e.relatedTarget && e.target.matches(':focus-visible'))}
      onBlur={() => setRing(false)}
      onPointerDown={() => setRing(false)}
      onKeyDown={(e) => {
        if (e.key === 'Tab' && e.target === root.current && !e.ctrlKey && !e.altKey && walk(e.shiftKey ? -1 : 1)) e.preventDefault()
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.some((t) => t === 'Files' || t === ITEM)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      }}
      onDrop={(e) => {
        const [x, y] = toWorldPoint(e.clientX, e.clientY), id = e.dataTransfer.getData(ITEM), item = catalog.find((c) => c.id === id)
        const [, cloud, icon] = /^cloud:(aws|azure|gcp):(.+)$/.exec(id) ?? []
        if (!item && !icon && !e.dataTransfer.files.length) return
        e.preventDefault()
        if (icon) {
          root.current!.focus()
          void dropCloudIcon(cloud as CloudId, icon, { x, y })
        } else if (item) {
          beginGesture()
          adopt(insertAt(item.create(), { x, y }))
          commitGesture()
          root.current!.focus()
        } else {
          // Called within the event: file handles can only be taken from the drop while it is being dispatched.
          void openDataTransfer(e.dataTransfer, { x, y })
        }
      }}
    >
      <svg
        width="100%" height="100%" style={{ position: 'absolute', inset: 0, display: 'block', cursor }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          // Middle click would start the browser's autoscroll.
          if (e.button === 1) e.preventDefault()
          pointerDown(e.nativeEvent)
        }}
        onMouseDown={(e) => { if (e.button === 1) e.preventDefault() }}
        onPointerMove={(e) => pointerMove(e.nativeEvent)}
        onPointerUp={(e) => pointerUp(e.nativeEvent)}
        onPointerCancel={(e) => pointerCancel(e.nativeEvent)}
        onDoubleClick={(e) => doubleClick(e.nativeEvent)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Grid />
        <World><Scene /></World>
        <Overlay />
      </svg>
      <Laser />
      <Editor onClose={() => root.current?.focus({ preventScroll: true })} />
      <Announcer />
    </div>
  )
}

/** The pack is normally loaded already, since the icon was dragged out of it. */
async function dropCloudIcon(cloud: CloudId, id: string, at: { x: number; y: number }) {
  const { insertCloudIcon, loadCloud } = await import('../cloud')
  const icon = (await loadCloud(cloud)).find((i) => i.id === id)
  if (!icon) return
  beginGesture()
  try {
    adopt(insertCloudIcon(icon, at))
    commitGesture()
  } catch (err) {
    cancelGesture()
    throw err
  }
}

/** Selects the next element for keyboard users. False past either end, so Tab can leave the canvas. */
function walk(step: 1 | -1) {
  const { doc, selection } = useStore.getState(), els = doc.elements.filter((e) => !e.locked)
  const at = els.findIndex((e) => e.id === selection.at(-1))
  const next = els[at < 0 ? (step > 0 ? 0 : -1) : at + step]
  if (!next) return false
  setSelection([next.id])
  const b = boundsOne(next), seen = visibleBox()
  if (!contains(seen, b)) {
    const c = centerOf(b), v = viewport(), { w, h } = useView.getState()
    pan((w / 2 / v.zoom - v.x - c[0]) * v.zoom, (h / 2 / v.zoom - v.y - c[1]) * v.zoom)
  }
  return true
}

function Announcer() {
  const text = useStore((s) => {
    if (s.selection.length !== 1) return s.selection.length ? `${s.selection.length} elements selected` : ''
    const e = indexOf(s.doc.elements).get(s.selection[0])
    return e ? `${'kind' in e ? e.kind : e.type} ${textOf(e)}`.trim() : ''
  })
  return <div aria-live="polite" className="sr-only">{text}</div>
}

function Grid() {
  const on = useStore((s) => s.grid), v = useStore((s) => s.doc.viewport)
  if (!on) return null
  let step = 20 * v.zoom
  while (step < 14) step *= 2
  while (step > 56) step /= 2
  const r = Math.min(1.1, 0.5 + step / 50)
  return (
    <>
      <pattern id="canvas-grid" patternUnits="userSpaceOnUse" width={step} height={step} x={(v.x * v.zoom) % step - step / 2} y={(v.y * v.zoom) % step - step / 2}>
        <circle cx={step / 2} cy={step / 2} r={r} fill="var(--color-grid)" />
      </pattern>
      <rect width="100%" height="100%" fill="url(#canvas-grid)" />
    </>
  )
}

/** Only this group re-renders while panning; the scene inside it does not. */
function World({ children }: { children: ReactNode }) {
  const { x, y, zoom } = useStore((s) => s.doc.viewport)
  return <g transform={`scale(${zoom}) translate(${x} ${y})`}>{children}</g>
}

/** The visible area rounded out to tiles, as a string so that it only changes when a tile border is crossed. */
function cullArea(v: Viewport, w: number, h: number) {
  const tile = 2 ** Math.round(Math.log2(400 / v.zoom))
  const lo = (n: number) => Math.floor(n / tile) * tile, hi = (n: number) => Math.ceil(n / tile) * tile
  return [lo(-v.x), lo(-v.y), hi(w / v.zoom - v.x), hi(h / v.zoom - v.y)].join()
}

function Scene() {
  const w = useView((s) => s.w), h = useView((s) => s.h), erasing = useView((s) => s.erasing)
  const elements = useStore((s) => s.doc.elements), editing = useStore((s) => s.editing)
  const [x0, y0, x1, y1] = useStore((s) => cullArea(s.doc.viewport, w, h)).split(',').map(Number)
  const area = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, routes = layoutLines(elements)
  const shown = elements.filter((e) => e.id === editing || overlaps(area, grow(boundsOne(e, routes), bleed(e))))
  return (
    <>
      {shown.map((e) => {
        const route = routes.get(e.id), isEditing = e.id === editing, faded = erasing.has(e.id), old = nodes.get(e)
        if (old && old.props.route === route && old.props.editing === isEditing && old.props.faded === faded) return old
        const node = <ElementView key={e.id} el={e} route={route} editing={isEditing} faded={faded} />
        nodes.set(e, node)
        return node
      })}
      {shown.map((e) => isLine(e) && (e.text || e.id === editing) && (
        <LineLabel key={e.id} el={e} route={routes.get(e.id)!} editing={e.id === editing} faded={erasing.has(e.id)} />
      ))}
    </>
  )
}
/** React skips a child without even comparing props when it gets the same node again, which counts at 1000 elements. */
const nodes = new WeakMap<Element, ReactElement<ElementViewProps>>()

/** Selection, handles, guides: drawn in screen pixels so they keep their size at any zoom. */
function Overlay() {
  const v = useStore((s) => s.doc.viewport), elements = useStore((s) => s.doc.elements)
  const selection = useStore((s) => s.selection), editing = useStore((s) => s.editing)
  const guides = useView((s) => s.guides), marquee = useView((s) => s.marquee), target = useView((s) => s.target), busy = useView((s) => s.busy)
  const highlight = useView((s) => s.highlight)
  const index = indexOf(elements), routes = layoutLines(elements)
  const at = (p: Point) => toScreen(p, v), list = (pts: Point[]) => pts.map((p) => at(p).map((n) => n.toFixed(1)).join()).join(' ')
  const seen = visibleBox(v)
  const accent = { stroke: 'var(--color-accent)', fill: 'none' }
  const knob = { stroke: 'var(--color-accent)', strokeWidth: 1.25, fill: 'var(--color-panel)' }
  const into = target && index.get(target.id), dot = target?.at && at(target.at)
  return (
    <g pointerEvents="none">
      {!editing && selection.map((id) => {
        const e = index.get(id)
        if (!e || !overlaps(seen, boundsOne(e, routes))) return null
        if (isLine(e)) return selection.length > 1 && <polyline key={id} points={list(routeOf(e, routes).poly)} {...accent} strokeOpacity={0.6} />
        return selection.length > 1 && <polygon key={id} points={list(corners(fit(e), e.angle))} {...accent} strokeOpacity={0.6} />
      })}
      {highlight.map((id) => {
        const e = index.get(id)
        if (!e) return null
        if (isLine(e)) return <polyline key={id} points={list(routeOf(e, routes).poly)} {...accent} strokeWidth={4} strokeOpacity={0.6} />
        return <polygon key={id} points={list(corners(grow(fit(e), 4 / v.zoom), e.angle))} stroke="var(--color-accent)" strokeWidth={2} fill="var(--color-accent)" fillOpacity={0.1} />
      })}
      {!editing && <Handles v={v} busy={busy} accent={accent} knob={knob} at={at} list={list} />}
      {into && <polygon points={list(outline(into))} {...accent} strokeWidth={2} strokeLinejoin="round" />}
      {dot && <circle cx={dot[0]} cy={dot[1]} r={4} fill="var(--color-accent)" />}
      {guides.map((g, i) => {
        const [a, b] = g.axis === 'x' ? [at([g.at, g.from]), at([g.at, g.to])] : [at([g.from, g.at]), at([g.to, g.at])]
        return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} {...accent} strokeWidth={1} strokeDasharray="4 3" />
      })}
      {marquee && (() => {
        const [x, y] = at([marquee.x, marquee.y])
        return <rect x={x} y={y} width={marquee.w * v.zoom} height={marquee.h * v.zoom} stroke="var(--color-accent)" fill="var(--color-accent)" fillOpacity={0.07} />
      })()}
    </g>
  )
}

function Handles({ v, busy, accent, knob, at, list }: {
  v: Viewport; busy: boolean; accent: object; knob: object; at: (p: Point) => Point; list: (pts: Point[]) => string
}) {
  const line = selectedLine()
  if (line) {
    const route = routeOf(line)
    return lineHandles(line, route, v.zoom).filter((h) => !busy || h.kind === 'point').map((h, i) => {
      const [x, y] = at(h.p)
      return h.kind === 'point'
        ? <circle key={i} cx={x} cy={y} r={4.5} {...knob} />
        : <circle key={i} cx={x} cy={y} r={3.5} {...knob} fillOpacity={0.6} strokeOpacity={0.6} />
    })
  }
  const s = selectionBox()
  if (!s) return null
  const locked = s.els.every((e) => e.locked), [rx, ry] = at(rotateHandle(s, v.zoom))
  return (
    <>
      <polygon points={list(corners(grow(s.box, GAP / v.zoom), s.angle))} {...accent} strokeDasharray={locked ? '3 3' : undefined} />
      {!busy && !locked && (
        <>
          {handlesOf(s, v.zoom).map(({ h, p }) => {
            const [x, y] = at(p)
            return <rect key={h} x={x - 4} y={y - 4} width={8} height={8} rx={1.5} transform={`rotate(${(s.angle * 180) / Math.PI} ${x} ${y})`} {...knob} />
          })}
          <circle cx={rx} cy={ry} r={4.5} {...knob} />
        </>
      )}
    </>
  )
}
