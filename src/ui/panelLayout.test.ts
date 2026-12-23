import { describe, expect, test } from 'vitest'
import { clampPanelWidth, getPanelBounds, LEFT_MAX, LEFT_MIN, MIN_CANVAS_WIDTH, RIGHT_MAX, RIGHT_MIN } from './panelLayout'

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
