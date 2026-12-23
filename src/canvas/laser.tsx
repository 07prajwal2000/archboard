/** The laser pointer: a short-lived trail on its own canvas. Never part of the document, exports or undo. */
import { useEffect, useRef } from 'react'
import type { Point } from '../core/types'
import { add, dist } from './geometry'
import { toScreen, useView, viewport } from './view'

export interface Sample { p: Point; t: number }
interface Beam { points: Sample[]; held: boolean }

const LIFE = 900
/** Newer samples closer than this replace the last one: hand jitter would show as wobble. */
const SPACING = 3
/** Drawn in order. `r` is a radius in screen pixels, `life` the share of the trail it covers, so the tail cools from white to faint red. */
const LAYERS = [
  { color: '--color-laser', r: 15, alpha: 0.05, life: 0.8 },
  { color: '--color-laser', r: 11.5, alpha: 0.07, life: 0.85 },
  { color: '--color-laser', r: 8.5, alpha: 0.11, life: 0.9 },
  { color: '--color-laser', r: 6, alpha: 0.2, life: 0.95 },
  { color: '--color-laser', r: 3.6, alpha: 0.55, life: 1 },
  { color: '--color-laser', r: 3, alpha: 1, life: 0.8 },
  { color: '--color-laser-core', r: 1.3, alpha: 0.95, life: 0.6 },
]

let beams: Beam[] = []
let wake = () => {}

export function laserStart(p: Point) {
  laserEnd()
  beams.push({ points: [{ p, t: performance.now() }], held: true })
  wake()
}
export function laserMove(p: Point) {
  const points = beams.at(-1)?.points
  if (!points) return
  if (points.length > 1 && dist(points.at(-1)!.p, points.at(-2)!.p) * viewport().zoom < SPACING) points.pop()
  points.push({ p, t: performance.now() })
}
export function laserEnd() {
  const beam = beams.at(-1)
  if (beam) beam.held = false
}

/** Points along a smooth curve through the samples, about 6 px apart. Handles stay within a third of a stretch, so it cannot loop. */
export function curve(s: Sample[]): Sample[] {
  const out = s.slice(0, 1)
  const along = (i: number): Point => {
    const p = s[Math.max(0, i - 1)].p, q = s[Math.min(s.length - 1, i + 1)].p, d = dist(p, q) || 1
    return [(q[0] - p[0]) / d, (q[1] - p[1]) / d]
  }
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i], d = dist(a.p, b.p), n = Math.max(1, Math.min(40, Math.ceil(d / 6)))
    const c = add(a.p, along(i - 1), d / 3), e = add(b.p, along(i), -d / 3)
    for (let j = 1; j <= n; j++) {
      const u = j / n, v = 1 - u
      const at = (k: 0 | 1) => v * v * v * a.p[k] + 3 * v * v * u * c[k] + 3 * v * u * u * e[k] + u * u * u * b.p[k]
      out.push({ p: [at(0), at(1)], t: a.t + (b.t - a.t) * u })
    }
  }
  return out
}

function draw(g: CanvasRenderingContext2D, now: number, steady: boolean) {
  const v = viewport(), css = getComputedStyle(g.canvas)
  const trails = beams.map(({ points }) => {
    const line = curve(points.map((q) => ({ p: toScreen(q.p, v), t: q.t }))), last = line.length - 1
    return line.map(({ p, t }, i) => {
      const a = line[Math.max(0, i - 1)].p, b = line[Math.min(last, i + 1)].p, d = dist(a, b) || 1
      const [x1, y1, x2, y2] = [p[0] - a[0], p[1] - a[1], b[0] - p[0], b[1] - p[1]]
      // Round caps at the tip and where the line turns too sharply for the ribbon to look round by itself.
      const round = i === last || x1 * x2 + y1 * y2 < 0.8 * Math.hypot(x1, y1) * Math.hypot(x2, y2)
      return { x: p[0], y: p[1], nx: (b[1] - a[1]) / d, ny: (a[0] - b[0]) / d, age: steady ? 0 : (now - t) / LIFE, round }
    })
  })
  for (const { color, r, alpha, life } of LAYERS) {
    g.fillStyle = css.getPropertyValue(color)
    g.globalAlpha = alpha
    for (const trail of trails) {
      const line = trail.filter((q) => q.age < life), size = (q: { age: number }) => r * Math.sqrt(1 - q.age / life)
      // One fill per layer, so nothing gets darker where the line crosses itself.
      g.beginPath()
      for (const q of line) g.lineTo(q.x + q.nx * size(q), q.y + q.ny * size(q))
      for (const q of line.toReversed()) g.lineTo(q.x - q.nx * size(q), q.y - q.ny * size(q))
      g.closePath()
      for (const q of line) {
        if (!q.round) continue
        // The tip is a hot dot, a little wider than the line. Same winding as the ribbon, or they would cancel out.
        const radius = size(q) * (q === line.at(-1) ? 1.45 : 1)
        g.moveTo(q.x + radius, q.y)
        g.arc(q.x, q.y, radius, 0, Math.PI * 2)
      }
      g.fill()
    }
  }
}

export function Laser() {
  const ref = useRef<HTMLCanvasElement>(null), w = useView((s) => s.w), h = useView((s) => s.h)
  useEffect(() => {
    const canvas = ref.current!, g = canvas.getContext('2d')!, calm = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    const tick = () => {
      const now = performance.now(), scale = devicePixelRatio
      // With reduced motion the line neither shrinks nor chases the pointer: it stays while drawing and then goes at once.
      const steady = calm.matches
      for (const b of beams) {
        const tip = b.points.at(-1)!
        if (b.held) tip.t = now
        b.points = steady ? (b.held || now - tip.t < LIFE ? b.points.slice(-3000) : []) : b.points.filter((q) => now - q.t < LIFE)
      }
      beams = beams.filter((b) => b.points.length)
      const W = Math.round(canvas.clientWidth * scale), H = Math.round(canvas.clientHeight * scale)
      if (canvas.width !== W || canvas.height !== H) Object.assign(canvas, { width: W, height: H })
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, W, H)
      g.setTransform(scale, 0, 0, scale, 0, 0)
      draw(g, now, steady)
      g.globalAlpha = 1
      frame = beams.length ? requestAnimationFrame(tick) : 0
    }
    wake = () => { frame ||= requestAnimationFrame(tick) }
    wake()
    return () => {
      cancelAnimationFrame(frame)
      wake = () => {}
    }
  }, [])
  return <canvas ref={ref} aria-hidden style={{ position: 'absolute', inset: 0, width: w, height: h, pointerEvents: 'none' }} />
}
