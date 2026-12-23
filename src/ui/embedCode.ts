/** The iframe code of "Embed in a page…". The parameters are those `src/embed/view.ts` reads. */

export interface EmbedOptions {
  /** Null is responsive 16:9. */
  size: { w: number; h: number } | null
  /** Null follows the reader's system. */
  theme: 'light' | 'dark' | null
  controls: boolean
  transparent: boolean
}

export const embedDefaults: EmbedOptions = { size: null, theme: null, controls: true, transparent: false }

/** Parameters at their default are left out. */
export function embedSrc(app: string, url: string, o: EmbedOptions): string {
  const query = ['embed', `url=${encodeURIComponent(url)}`]
  if (o.theme) query.push(`theme=${o.theme}`)
  if (!o.controls) query.push('controls=0')
  if (o.transparent) query.push('background=0')
  return `${app}?${query.join('&')}`
}

/** `color-scheme:normal` because a browser paints a frame opaque when its scheme differs from the page's. */
export function embedStyle(o: EmbedOptions) {
  return {
    width: o.size ? `${o.size.w}px` : '100%',
    ...(o.size ? { maxWidth: '100%', height: `${o.size.h}px` } : { aspectRatio: '16/9' }),
    border: 0,
    ...(o.transparent && { colorScheme: 'normal' }),
  }
}

const attr = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export function embedCode(app: string, url: string, title: string, o: EmbedOptions): string {
  const style = Object.entries(embedStyle(o))
    .map(([key, value]) => `${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${value}`)
    .join('; ')
  return `<iframe src="${attr(embedSrc(app, url, o))}"
  title="${attr(title)}"
  style="${style}" loading="lazy" allowfullscreen></iframe>`
}
