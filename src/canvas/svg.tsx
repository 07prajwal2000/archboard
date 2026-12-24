import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { Element } from '../core/types'
import { isLine } from './box'
import { grow, union } from './geometry'
import { bleed, ElementView, LineLabel } from './render'
import { layoutLines } from './route'
import { boundsOne, within } from './scene'
import { ExportTheme, token } from './theme'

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
    <ExportTheme value={opts.theme}>
      <svg xmlns="http://www.w3.org/2000/svg" width={w} height={h} viewBox={`${box.x} ${box.y} ${w} ${h}`} color="var(--color-ink)" fontFamily="var(--font-sans)">
        {opts.background && <rect x={box.x} y={box.y} width={w} height={h} fill="var(--color-canvas)" />}
        {els.map((e) => <ElementView key={e.id} el={e} route={routes.get(e.id)} />)}
        {els.map((e) => isLine(e) && <LineLabel key={e.id} el={e} route={routes.get(e.id)!} />)}
      </svg>
    </ExportTheme>,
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
