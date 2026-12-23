import { expect, test } from 'vitest'
import type { Point } from '../core/types'
import { dist } from './geometry'
import { curve } from './laser'

test('the laser curve passes through every sample without gaps, corners in a circle, or overshoot', () => {
  const at = (i: number): Point => [100 * Math.cos(i / 3), 100 * Math.sin(i / 3)]
  const samples = Array.from({ length: 12 }, (_, i) => ({ p: at(i), t: i * 16 })), out = curve(samples)
  for (const s of samples) expect(Math.min(...out.map((q) => dist(q.p, s.p)))).toBeLessThan(0.001)
  for (let i = 1; i < out.length; i++) {
    expect(dist(out[i].p, out[i - 1].p)).toBeLessThan(8)
    expect(out[i].t).toBeGreaterThanOrEqual(out[i - 1].t)
  }
  // The ends have no neighbour to take a direction from; in between it follows the circle.
  for (const q of out.filter((q) => q.t > 16 && q.t < 160)) expect(Math.abs(dist(q.p, [0, 0]) - 100)).toBeLessThan(1)
  // A sharp turn after a long stretch must not swing past the point.
  expect(Math.max(...curve([[0, 0], [300, 0], [303, 3], [0, 6]].map(([x, y], t) => ({ p: [x, y], t }))).map((q) => q.p[0]))).toBeLessThan(306)
})
