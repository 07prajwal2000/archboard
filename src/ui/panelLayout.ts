export type PanelSide = 'left' | 'right'

export const PANEL_LAYOUT_KEY = 'archboard-panels'

export const LEFT_DEFAULT = 256
export const LEFT_MIN = 200
export const LEFT_MAX = 480

export const RIGHT_DEFAULT = 288
export const RIGHT_MIN = 240
export const RIGHT_MAX = 520

export const MIN_CANVAS_WIDTH = 420

export interface PanelLayout {
  leftOpen: boolean
  rightOpen: boolean
  leftWidth: number
  rightWidth: number
}

export function getPanelBounds(side: PanelSide, viewportWidth: number, otherOpenWidth: number) {
  const min = side === 'left' ? LEFT_MIN : RIGHT_MIN
  const absMax = side === 'left' ? LEFT_MAX : RIGHT_MAX
  const maxByViewport = viewportWidth > 0 ? viewportWidth - otherOpenWidth - MIN_CANVAS_WIDTH : absMax
  const max = Math.max(min, Math.min(absMax, Math.floor(maxByViewport)))
  return { min, max }
}

export function clampPanelWidth(
  side: PanelSide,
  width: number,
  viewportWidth: number,
  otherOpenWidth: number,
): number {
  const { min, max } = getPanelBounds(side, viewportWidth, otherOpenWidth)
  if (!Number.isFinite(width)) return side === 'left' ? LEFT_DEFAULT : RIGHT_DEFAULT
  return Math.round(Math.min(max, Math.max(min, width)))
}

/** Synchronously reads persisted panel state so nothing jumps on refresh. */
export function loadPanelLayout(): PanelLayout {
  const narrow = typeof window !== 'undefined' && window.innerWidth < 900
  const defaults: PanelLayout = {
    leftOpen: !narrow,
    rightOpen: !narrow,
    leftWidth: LEFT_DEFAULT,
    rightWidth: RIGHT_DEFAULT,
  }
  if (typeof window === 'undefined') return defaults

  try {
    const raw = window.localStorage.getItem(PANEL_LAYOUT_KEY)
    if (!raw) return defaults
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return defaults
    const rec = parsed as Record<string, unknown>

    const vw = window.innerWidth
    const leftOpen = narrow ? false : typeof rec.leftOpen === 'boolean' ? rec.leftOpen : defaults.leftOpen
    const rightOpen = narrow ? false : typeof rec.rightOpen === 'boolean' ? rec.rightOpen : defaults.rightOpen
    const rawLeft = typeof rec.leftWidth === 'number' ? rec.leftWidth : LEFT_DEFAULT
    const rawRight = typeof rec.rightWidth === 'number' ? rec.rightWidth : RIGHT_DEFAULT

    const leftWidth = clampPanelWidth('left', rawLeft, vw, rightOpen ? rawRight : 0)
    const rightWidth = clampPanelWidth('right', rawRight, vw, leftOpen ? leftWidth : 0)
    return { leftOpen, rightOpen, leftWidth, rightWidth }
  } catch {
    return defaults
  }
}

export function savePanelLayout(layout: PanelLayout) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PANEL_LAYOUT_KEY, JSON.stringify(layout))
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

const CATEGORIES_KEY = 'archboard-library-categories'

/** The library categories the user opened or closed, by name. One that is not listed has its default. */
export function loadOpenCategories(): Record<string, boolean> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(CATEGORIES_KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object') return {}
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === 'boolean'))
  } catch {
    return {}
  }
}

export function saveOpenCategories(open: Record<string, boolean>) {
  try {
    window.localStorage.setItem(CATEGORIES_KEY, JSON.stringify(open))
  } catch {
    // Blocked or full storage: the choice lasts as long as the page.
  }
}
