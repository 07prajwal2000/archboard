/** Positions a native popover="auto" element relative to an anchor rect, clamped to the viewport. */
export function positionPopoverAt(
  pop: HTMLElement,
  anchorX: number,
  anchorY: number,
  opts: { align?: 'left' | 'right' | 'center'; above?: boolean; gap?: number } = {},
) {
  const { align = 'left', above = false, gap = 6 } = opts
  pop.style.margin = '0'
  pop.style.inset = 'auto'
  pop.style.position = 'fixed'

  // Measure after showing in top layer.
  const rect = pop.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight

  let left = anchorX
  if (align === 'right') left = anchorX - rect.width
  else if (align === 'center') left = anchorX - rect.width / 2

  let top = above ? anchorY - rect.height - gap : anchorY + gap
  if (top + rect.height > vh - 8) {
    top = Math.max(8, anchorY - rect.height - gap)
  }
  if (top < 8) top = 8
  if (left + rect.width > vw - 8) left = Math.max(8, vw - rect.width - 8)
  if (left < 8) left = 8

  pop.style.left = `${Math.round(left)}px`
  pop.style.top = `${Math.round(top)}px`
}

export function showAnchoredPopover(
  pop: HTMLElement | null,
  anchor: HTMLElement | null,
  opts: { align?: 'left' | 'right' | 'center'; above?: boolean; gap?: number } = {},
) {
  if (!pop || !anchor) return
  if (pop.matches(':popover-open')) {
    pop.hidePopover()
    return
  }
  const r = anchor.getBoundingClientRect()
  const x = opts.align === 'right' ? r.right : opts.align === 'center' ? r.left + r.width / 2 : r.left
  const y = opts.above ? r.top : r.bottom
  pop.showPopover()
  positionPopoverAt(pop, x, y, opts)
}
