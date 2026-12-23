/** Tables, API blocks and wireframes are laid out with fixed text sizes, so the font size scales the whole shape. */
import type { ShapeDef } from '../core/contracts'
import type { ApiElement, TableElement, UiElement } from '../core/types'

/** 13 and 14 are the sizes elements are created with, and both draw at 1x. */
export const fontScale = (fontSize: number) => (fontSize > 14 ? fontSize / 14 : fontSize < 13 ? fontSize / 13 : 1)

export function scaled<E extends TableElement | ApiElement | UiElement>(def: ShapeDef<E>): ShapeDef<E> {
  const { Render, minSize, ports } = def
  const unscaled = (el: E, k: number): E => ({ ...el, w: el.w / k, h: el.h / k })
  return {
    ...def,
    Render({ el }) {
      const k = fontScale(el.style.fontSize)
      return (
        <g transform={`scale(${k})`}>
          <Render el={unscaled(el, k)} />
        </g>
      )
    },
    minSize: minSize && ((el) => {
      const k = fontScale(el.style.fontSize)
      const min = minSize(unscaled(el, k))
      return { w: Math.ceil(min.w * k), h: Math.ceil(min.h * k) }
    }),
    ports: ports && ((el) => {
      const k = fontScale(el.style.fontSize)
      return ports(unscaled(el, k)).map((p) => ({ ...p, y: p.y * k }))
    }),
  }
}
