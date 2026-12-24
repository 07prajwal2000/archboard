import { createContext } from 'react'
import type { Style } from '../core/types'

const themes = new Map<string, Map<string, string>>()
/** Value of a design token in either theme, whichever is active. */
export function token(name: string, theme: 'light' | 'dark'): string {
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

type Colors = Pick<Style, 'stroke' | 'fill'>

/** Black or white, whichever reads on a `#rrggbb` fill. */
function contrast(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b < 140 ? '#ffffff' : '#000000'
}

/**
 * Mermaid's color variables. The element's stroke and fill act as on a shape: stroke colors outlines, lines
 * and text, fill colors the boxes. Left alone, everything follows the theme. `of` reads a token.
 */
export function diagramVars({ stroke, fill }: Colors, of: (token: string) => string): Record<string, string> {
  const value = (c: string) => c.replace(/^var\(--color-([\w-]+)\)$/, (_, name: string) => of(name))
  const pen = stroke === 'auto' || stroke === 'none' ? undefined : value(stroke)
  const paper = fill === 'none' ? undefined : fill === 'auto' ? of('ink') : value(fill)
  const all = (names: string, color: string) => names.split(' ').map((n) => [n, color])
  const outline = (fallback: string) => (stroke === 'none' ? 'transparent' : pen ?? of(fallback))
  return Object.fromEntries([
    ...all('background', of('canvas')),
    ...all('secondaryColor tertiaryColor clusterBkg', of('raised')),
    ...all('primaryColor mainBkg actorBkg stateBkg taskBkgColor labelBoxBkgColor erMarkerFill rowEven', paper ?? of('panel')),
    ...all('noteBkgColor rowOdd', paper ?? of('raised')),
    ...all('primaryBorderColor nodeBorder actorBorder labelBoxBorderColor taskBorderColor', outline('muted')),
    ...all('clusterBorder noteBorderColor', outline('line')),
    ...all('lineColor arrowheadColor signalColor actorLineColor transitionColor', pen ?? of('muted')),
    // Sits on a dot of the line color. Mermaid's default inverts that color, which leaves grey on grey.
    ...all('sequenceNumberColor', pen?.startsWith('#') ? contrast(pen) : of('canvas')),
    ...all('textColor titleColor signalTextColor loopTextColor erEdgeLabelColor flowchartEdgeLabelColor', pen ?? of('ink')),
    ...all('primaryTextColor nodeTextColor actorTextColor noteTextColor classText stateLabelColor taskTextColor labelTextColor erRowOddTextColor erRowEvenTextColor',
      pen ?? (paper?.startsWith('#') ? contrast(paper) : of('ink'))),
  ])
}

/**
 * A Mermaid picture in the app's colors. It stays an image, so markup from a stranger's file never joins the page;
 * an image cannot see the page's CSS, so the values are written onto its root.
 */
export function themeDiagram(dataUrl: string, theme: 'light' | 'dark', style: Colors): string {
  const [head, data] = dataUrl.split(',')
  const vars = Object.entries(diagramVars(style, (name) => token(`--color-${name}`, theme)))
    // A color from a file must not end the attribute it goes into.
    .map(([name, color]) => `--mermaid-${name}:${color.replace(/[^\w#(),.%/ -]/g, '')};`).join('')
  // atob gives one character per byte and only ASCII is added, so non-English labels survive the round trip.
  return `${head},${btoa(atob(data).replace(' style="', ` style="${vars}`))}`
}

/** Set while exporting, whose theme need not be the one on screen. */
export const ExportTheme = createContext<'light' | 'dark' | null>(null)
