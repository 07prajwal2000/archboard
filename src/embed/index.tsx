/**
 * The read-only viewer behind `?embed`, for an iframe in someone else's page. It shows the exported SVG as an
 * image, so there is no editing code to switch off, and it keeps nothing: no storage, history or service worker.
 */
import { Maximize, Minus, Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import type { Root } from 'react-dom/client'
// Past `index` on purpose: through it, a reader of a blog would download the editor, storage and agent tools too.
import { toSvg } from '../canvas/svg'
import { loadDoc } from '../core/store'
import type { Doc } from '../core/types'
import { fetchDocFromUrl } from '../io/url'
import { fit, readParams, zoomAt, type Size, type View } from './view'

interface Picture extends Size { src: string; name: string }

export function showEmbed(root: Root) {
  const { url, theme, controls } = readParams(location.search)
  const show = (content: Picture | string) =>
    root.render(<Viewer content={content} controls={controls} href={url ? `?url=${encodeURIComponent(url)}` : './'} />)

  if (!url) return show('No diagram address. Add &url= with the address of a diagram file.')
  show('Loading diagram…')

  const draw = (doc: Doc) => {
    if (!doc.elements.length) return show('This diagram is empty.')
    // In memory only, because shapes read embedded images from the store. Nothing saves it: only `boot` does that.
    loadDoc(doc)
    const dark = matchMedia('(prefers-color-scheme: dark)')
    let src = ''
    const paint = () => {
      const svg = toSvg(doc.elements, { background: false, theme: theme ?? (dark.matches ? 'dark' : 'light') })
      const [, w, h] = svg.match(/width="(\d+)" height="(\d+)"/)!
      const old = src
      src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
      flushSync(() => show({ src, name: doc.name, w: Number(w), h: Number(h) }))
      URL.revokeObjectURL(old)
    }
    paint()
    if (!theme) dark.addEventListener('change', paint)
  }

  fetchDocFromUrl(url)
    .then(
      ({ doc }) => draw(doc),
      // Without the address, which the reader can do nothing with and which would fill a small frame.
      (e: Error) => show(`Could not load the diagram. ${e.message.replace(/(?: at|:) https:\/\/\S+[\s\S]*$/, '')}`),
    )
    .catch(() => show('Could not draw this diagram.'))
}

const button = 'flex h-6 items-center justify-center rounded text-ink hover:bg-raised'
const box = 'flex items-center rounded-md border border-line bg-panel p-px'

function Viewer({ content, controls, href }: { content: Picture | string; controls: boolean; href: string }) {
  const stage = useRef<HTMLDivElement>(null)
  const [frame, setFrame] = useState<Size>({ w: 0, h: 0 })
  /** Where the reader put it. Null follows the size of the frame. */
  const [moved, setMoved] = useState<View | null>(null)
  const [hint, setHint] = useState(false)
  const [broken, setBroken] = useState('')
  const picture = typeof content === 'string' || content.src === broken ? null : content
  const fitted = picture && fit(frame, picture)
  // For listeners that are added once.
  const latest = useRef(fitted)
  latest.current = fitted

  const move = (to: (v: View, fitZoom: number) => View) => {
    const f = latest.current
    if (f) setMoved((v) => to(v ?? f, f.zoom))
  }
  const zoomCentered = (factor: number) => {
    const el = stage.current!
    move((v, min) => zoomAt(v, el.clientWidth / 2, el.clientHeight / 2, factor, min))
  }

  useLayoutEffect(() => {
    const el = stage.current!
    const watch = new ResizeObserver(() => setFrame({ w: el.clientWidth, h: el.clientHeight }))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    const el = stage.current!, stop = new AbortController(), listen = { passive: false, signal: stop.signal }
    const local = (x: number, y: number): [number, number] => {
      const r = el.getBoundingClientRect()
      return [x - r.left, y - r.top]
    }
    let timer = 0
    el.addEventListener('wheel', (e) => {
      if (!latest.current) return
      // A plain wheel belongs to the page around the frame: leave it alone and say how to zoom.
      if (!e.ctrlKey && !e.metaKey) {
        setHint(true)
        clearTimeout(timer)
        timer = window.setTimeout(() => setHint(false), 1500)
        return
      }
      e.preventDefault()
      // Capped so that one notch of a mouse wheel and a pinch both feel right, as on the canvas.
      const dy = Math.max(-30, Math.min(30, e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1)))
      move((v, min) => zoomAt(v, ...local(e.clientX, e.clientY), Math.exp(-dy * 0.008), min))
    }, listen)

    // Two fingers pan and zoom. One is left to the browser, which scrolls the page around the frame.
    let last: { at: [number, number]; apart: number } | null = null
    const touch = (e: TouchEvent) => {
      if (e.touches.length !== 2) return void (last = null)
      if (e.cancelable) e.preventDefault()
      const [a, b] = [e.touches[0], e.touches[1]], was = last
      const now = last = {
        at: local((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2),
        apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      }
      if (was?.apart) move((v, min) => {
        const z = zoomAt(v, ...was.at, now.apart / was.apart, min)
        return { ...z, x: z.x + now.at[0] - was.at[0], y: z.y + now.at[1] - was.at[1] }
      })
    }
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) el.addEventListener(type, touch, listen)

    // Safari on a Mac reports trackpad pinches as its own gesture events. On iOS the touches above do it.
    if (!('ontouchstart' in window)) {
      let scale = 1
      const pinch = (e: Event) => {
        e.preventDefault()
        const g = e as Event & { scale: number; clientX: number; clientY: number }
        const factor = e.type === 'gesturestart' ? 1 : g.scale / scale
        scale = g.scale
        move((v, min) => zoomAt(v, ...local(g.clientX, g.clientY), factor, min))
      }
      el.addEventListener('gesturestart', pinch, listen)
      el.addEventListener('gesturechange', pinch, listen)
    }
    return () => {
      stop.abort()
      clearTimeout(timer)
    }
  }, [])

  const keys = (e: KeyboardEvent) => {
    if (!picture || e.ctrlKey || e.metaKey || e.altKey) return
    const pan = ({ ArrowLeft: [48, 0], ArrowRight: [-48, 0], ArrowUp: [0, 48], ArrowDown: [0, -48] } as Record<string, number[]>)[e.key]
    if (pan) move((v) => ({ ...v, x: v.x + pan[0], y: v.y + pan[1] }))
    else if (e.key === '+' || e.key === '=') zoomCentered(1.2)
    else if (e.key === '-' || e.key === '_') zoomCentered(1 / 1.2)
    else if (e.key === '0' || (e.shiftKey && e.code === 'Digit1')) setMoved(null)
    else return
    e.preventDefault()
  }

  const drag = useRef<[number, number]>([0, 0])
  const view = moved ?? fitted

  return (
    <main className="relative h-full" onKeyDown={keys}>
      <div
        ref={stage}
        {...(picture && { tabIndex: 0, role: 'group', 'aria-label': 'Diagram. Arrow keys pan, plus and minus zoom, 0 fits.' })}
        className={`absolute inset-0 overflow-hidden select-none ${picture ? 'touch-pan-x touch-pan-y cursor-grab active:cursor-grabbing' : ''}`}
        style={{ outlineOffset: -2 }}
        onMouseDown={(e) => e.button === 1 && e.preventDefault()}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch' || e.button > 1) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = [e.clientX, e.clientY]
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'touch' || !e.currentTarget.hasPointerCapture(e.pointerId)) return
          const dx = e.clientX - drag.current[0], dy = e.clientY - drag.current[1]
          drag.current = [e.clientX, e.clientY]
          if (dx || dy) move((v) => ({ ...v, x: v.x + dx, y: v.y + dy }))
        }}
      >
        {picture && view && frame.w > 0 && (
          // Sized rather than transformed, so that the browser draws the SVG again and it stays sharp.
          <img
            src={picture.src}
            alt={picture.name}
            draggable={false}
            onError={() => setBroken(picture.src)}
            className="absolute max-w-none"
            style={{ left: view.x, top: view.y, width: picture.w * view.zoom, height: picture.h * view.zoom }}
          />
        )}
      </div>
      {!picture && (
        <p role="status" className="absolute inset-0 m-0 flex items-center justify-center px-4 pb-6 text-center text-muted">
          {typeof content === 'string' ? content : 'Could not draw this diagram.'}
        </p>
      )}
      {hint && (
        <div role="status" className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md border border-line bg-panel px-2 py-1 text-[11px] whitespace-nowrap text-muted">
          {/Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl'} + scroll to zoom
        </div>
      )}
      <div className="absolute right-1 bottom-1 flex gap-1 text-[11px]">
        {controls && picture && (
          <div className={box}>
            <button type="button" aria-label="Zoom out" title="Zoom out (-)" className={`${button} w-6`} onClick={() => zoomCentered(1 / 1.2)}>
              <Minus className="size-3.5" />
            </button>
            <button type="button" aria-label="Zoom in" title="Zoom in (+)" className={`${button} w-6`} onClick={() => zoomCentered(1.2)}>
              <Plus className="size-3.5" />
            </button>
            <button type="button" aria-label="Fit diagram" title="Fit diagram (0)" className={`${button} w-6`} onClick={() => setMoved(null)}>
              <Maximize className="size-3.5" />
            </button>
          </div>
        )}
        <div className={box}>
          <a href={href} target="_blank" rel="noopener" className={`${button} px-2 no-underline`}>Open in Archboard</a>
        </div>
      </div>
    </main>
  )
}
