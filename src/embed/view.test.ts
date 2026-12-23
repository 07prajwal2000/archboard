import { expect, test } from 'vitest'
import { fit, readParams, zoomAt } from './view'

test('parameters', () => {
  expect(readParams('?embed&url=https://a.dev/x.json')).toEqual({ url: 'https://a.dev/x.json', theme: null, controls: true })
  expect(readParams('?embed&url=&theme=blue&controls=1')).toEqual({ url: null, theme: null, controls: true })
  expect(readParams('?embed&theme=dark&controls=0')).toEqual({ url: null, theme: 'dark', controls: false })
})

test('fit centers the whole picture and never enlarges it', () => {
  // Small: stays at 100%, centered above the controls.
  expect(fit({ w: 800, h: 450 }, { w: 100, h: 100 })).toEqual({ zoom: 1, x: 350, y: 8 + (406 - 100) / 2 })
  // Large: the tighter side decides, and nothing is cut off.
  const v = fit({ w: 280, h: 180 }, { w: 4000, h: 1000 })
  expect(v.zoom).toBe(264 / 4000)
  expect(v.x).toBe(8)
  expect(v.y + 1000 * v.zoom).toBeLessThanOrEqual(180 - 36)
  // A frame that is not shown yet must not turn the picture inside out.
  expect(fit({ w: 0, h: 0 }, { w: 100, h: 100 }).zoom).toBeGreaterThan(0)
})

test('zoom keeps the point under the pointer and stays in range', () => {
  const v = { x: 20, y: 30, zoom: 0.5 }
  const z = zoomAt(v, 120, 80, 2, 0.5)
  expect([(120 - z.x) / z.zoom, (80 - z.y) / z.zoom]).toEqual([(120 - v.x) / v.zoom, (80 - v.y) / v.zoom])
  expect(zoomAt(v, 0, 0, 1000, 0.5).zoom).toBe(16)
  expect(zoomAt(v, 0, 0, 0.001, 0.5).zoom).toBe(0.1)
  // A diagram that only fits below 10% can still be zoomed back out to that.
  expect(zoomAt(v, 0, 0, 0.001, 0.04).zoom).toBe(0.04)
})
