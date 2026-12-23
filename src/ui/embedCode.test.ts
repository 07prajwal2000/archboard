import { describe, expect, it } from 'vitest'
import { readParams } from '../embed/view'
import { embedCode, embedDefaults, embedSrc } from './embedCode'

const app = 'https://example.com/archboard/'
const file = 'https://example.com/a diagram.json?x=1&theme=dark'

describe('embed code', () => {
  it('leaves defaults out and keeps an & of the file address inside url', () => {
    const src = embedSrc(app, file, embedDefaults)
    expect(src).toBe(`${app}?embed&url=${encodeURIComponent(file)}`)
    expect(readParams(new URL(src).search)).toEqual({ url: file, theme: null, controls: true })
    expect(embedCode(app, file, 'Plan', embedDefaults)).toBe(
      `<iframe src="${app}?embed&#38;url=${encodeURIComponent(file)}"\n  title="Plan"\n` +
        `  style="width:100%; aspect-ratio:16/9; border:0" loading="lazy" allowfullscreen></iframe>`,
    )
  })

  it('writes every option', () => {
    const o = { size: { w: 600, h: 400 }, theme: 'dark', controls: false, transparent: true } as const
    expect(embedSrc(app, file, o)).toMatch(/&theme=dark&controls=0&background=0$/)
    expect(embedCode(app, file, 'Plan', o)).toContain(
      'style="width:600px; max-width:100%; height:400px; border:0; color-scheme:normal"',
    )
  })

  it('escapes the canvas name', () => {
    expect(embedCode(app, file, `a "b" <c> & 'd'`, embedDefaults)).toContain(
      'title="a &#34;b&#34; &#60;c&#62; &#38; &#39;d&#39;"',
    )
  })
})
