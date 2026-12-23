import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { Element } from '../core/types'
import { isLine } from './box'
import { grow, union } from './geometry'
import { bleed, ElementView, LineLabel } from './render'
import { layoutLines } from './route'
import { boundsOne, within } from './scene'

const themes = new Map<string, Map<string, string>>()
/** Value of a design token in either theme, whichever is active. */
function token(name: string, theme: 'light' | 'dark'): string {
  let values = themes.get(theme)
  if (!values) themes.set(theme, (values = new Map()))
  if (!values.has(name)) {
    // Tokens are only defined on the root per theme, so switch it for one synchronous read; nothing paints between.
    const root = document.documentElement, before = root.getAttribute('data-theme')
    root.setAttribute('data-theme', theme)
    values.set(name, getComputedStyle(root).getPropertyValue(name).trim())
    if (before === null) root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', before)
  }
  return values.get(name)!
}

/** Standalone SVG document for the elements. */
export function toSvg(els: Element[], opts: { padding?: number; background: boolean; theme: 'light' | 'dark' }): string {
  if (!els.length) return ''
  // Routed within the whole document, so that exporting a selection shows it as it looks on the canvas.
  const routes = layoutLines(within(els))
  const box = grow(union(els.map((e) => grow(boundsOne(e, routes), bleed(e)))), opts.padding ?? 16)
  const w = Math.ceil(box.w), h = Math.ceil(box.h)
  // A client root rather than renderToString: shapes read files from the store, and static rendering sees its initial state.
  const host = document.createElement('div'), root = createRoot(host)
  flushSync(() => root.render(
    <svg xmlns="http://www.w3.org/2000/svg" width={w} height={h} viewBox={`${box.x} ${box.y} ${w} ${h}`} color="var(--color-ink)" fontFamily="var(--font-sans)">
      {opts.background && <rect x={box.x} y={box.y} width={w} height={h} fill="var(--color-canvas)" />}
      {els.map((e) => <ElementView key={e.id} el={e} route={routes.get(e.id)} />)}
      {els.map((e) => isLine(e) && <LineLabel key={e.id} el={e} route={routes.get(e.id)!} />)}
    </svg>,
  ))
  // Attributes only: a label that happens to read "var(--x)" is content.
  for (const node of host.querySelectorAll('*'))
    for (const attr of node.attributes)
      if (attr.value.includes('var('))
        attr.value = attr.value.replace(/var\((--[\w-]+)(?:,[^()]*)?\)/g, (all, name: string) => token(name, opts.theme) || all)
  const xml = new XMLSerializer().serializeToString(host.firstElementChild!)
  root.unmount()
  return xml
}
