import { describe, expect, test } from 'vitest'
import { fitBox, setView, toScreen } from './view'

describe('first fit', () => {
  test('centres what fits at 100% and shrinks what does not, clear of the zoom control', () => {
    setView({ top: 0, w: 1000, h: 800 })
    const small = { x: 500, y: 500, w: 200, h: 100 }
    const at = fitBox(small, 1)
    expect(at.zoom).toBe(1)
    expect(toScreen([600, 550], at)[0]).toBe(500)

    const big = { x: -100, y: -100, w: 4000, h: 3000 }
    const v = fitBox(big, 1)
    expect(v.zoom).toBeLessThan(1)
    const [left, top] = toScreen([big.x, big.y], v), [right, bottom] = toScreen([big.x + big.w, big.y + big.h], v)
    expect(Math.min(left, top, 1000 - right)).toBeGreaterThanOrEqual(56)
    expect(800 - bottom).toBeGreaterThanOrEqual(56)
  })
})
