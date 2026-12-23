import { describe, expect, test, vi } from 'vitest'
import { clampPanelWidth, getPanelBounds, LEFT_MAX, LEFT_MIN, loadOpenCategories, MIN_CANVAS_WIDTH, RIGHT_MAX, RIGHT_MIN, saveOpenCategories } from './panelLayout'

describe('panelLayout', () => {
  test('clamps left and right panels within absolute bounds on wide viewports', () => {
    expect(clampPanelWidth('left', 100, 1440, 288)).toBe(LEFT_MIN)
    expect(clampPanelWidth('left', 900, 1440, 288)).toBe(LEFT_MAX)
    expect(clampPanelWidth('right', 120, 1440, 256)).toBe(RIGHT_MIN)
    expect(clampPanelWidth('right', 900, 1440, 256)).toBe(RIGHT_MAX)
  })

  test('always leaves MIN_CANVAS_WIDTH room for the canvas', () => {
    const vw = 920
    const other = 288
    const bounds = getPanelBounds('left', vw, other)
    expect(bounds.max).toBe(vw - other - MIN_CANVAS_WIDTH)
    expect(clampPanelWidth('left', 480, vw, other)).toBe(vw - other - MIN_CANVAS_WIDTH)
  })

  test('never lets max drop below min on very narrow viewports', () => {
    const bounds = getPanelBounds('left', 500, 288)
    expect(bounds.max).toBe(bounds.min)
  })
})

test('library categories: stored choices come back, bad or blocked storage is ignored', () => {
  let raw: string | null = null
  vi.stubGlobal('window', { localStorage: { getItem: () => raw, setItem: (_: string, v: string) => (raw = v) } })
  expect(loadOpenCategories()).toEqual({})
  saveOpenCategories({ Compute: false, Data: true })
  expect(loadOpenCategories()).toEqual({ Compute: false, Data: true })
  for (const bad of ['{', 'null', '7', '{"Data":"yes"}']) {
    raw = bad
    expect(loadOpenCategories()).toEqual({})
  }
  vi.stubGlobal('window', { get localStorage(): never { throw new Error('blocked') } })
  expect(loadOpenCategories()).toEqual({})
  expect(() => saveOpenCategories({ Data: true })).not.toThrow()
  vi.unstubAllGlobals()
})
