/** Mermaid source to a standalone SVG picture. The library is large, so it loads on first use. */
import type { FileEntry } from '../core/types'
import { bytesToBase64 } from './format'

const PAD = 8

/** Throws with Mermaid's own message, which names the line, when the source does not parse. */
export async function renderMermaid(source: string): Promise<{ file: FileEntry; w: number; h: number }> {
  const { default: mermaid } = await import('mermaid')
  // Colors are applied where it is drawn, see canvas themeDiagram. 'strict' because the source may be a stranger's.
  const { svg } = await mermaid.render('mermaid', source, { config: { securityLevel: 'strict', theme: 'base' } })
  const [x, y, width, height] = /viewBox="([^"]*)"/.exec(svg)![1].split(/[\s,]+/).map(Number)
  const w = Math.ceil(width) + PAD * 2, h = Math.ceil(height) + PAD * 2
  // An image needs a size of its own.
  const sized = svg.replace(/^<svg\b(?:[^>"]|"[^"]*")*>/, (root) =>
    root
      .replace(/viewBox="[^"]*"/, `viewBox="${x - PAD} ${y - PAD} ${w} ${h}"`)
      .replace(/ width="[^"]*"/, ` width="${w}" height="${h}"`)
      .replace(/max-width:[^;"]*;/, ''))
  const dataUrl = `data:image/svg+xml;base64,${bytesToBase64(new TextEncoder().encode(sized))}`
  return { file: { name: 'diagram.svg', mime: 'image/svg+xml', dataUrl }, w, h }
}
