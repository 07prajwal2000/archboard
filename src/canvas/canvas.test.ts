import { beforeEach, expect, test } from 'vitest'
import { addElements, byId, connect, elements, updateElements } from '../core/commands'
import { emptyDoc, loadDoc, undo } from '../core/store'
import type { LineElement, Point } from '../core/types'
import { canvasActions } from './actions'
import { fit } from './box'
import { centerOf, corners, resizeBox, snapOffset } from './geometry'
import { moveSegment, routeElbow } from './line'
import { adopt, bindAt, boundsOf, hits, removeElements, routeOf } from './scene'
import { wrap } from './text'

beforeEach(() => loadDoc(emptyDoc()))

const near = (a: Point, b: Point) => {
  expect(a[0]).toBeCloseTo(b[0], 3)
  expect(a[1]).toBeCloseTo(b[1], 3)
}
const square = (pts: Point[]) => pts.slice(1).every((p, i) => Math.abs(p[0] - pts[i][0]) < 0.01 || Math.abs(p[1] - pts[i][1]) < 0.01)
const line = (id: string) => byId(id) as LineElement
const rect = (x: number, y: number, w = 100, h = 60) => addElements([{ type: 'rect', x, y, w, h, style: { radius: 0 } }])[0]
const run = (id: string) => canvasActions.find((a) => a.id === id)!.run()

test('unfilled shapes are hit on their outline, filled ones anywhere, rotated ones where they are drawn', () => {
  const [a, b, c] = addElements([
    { type: 'rect', w: 100, h: 60 },
    { type: 'ellipse', x: 200, w: 100, h: 60, style: { fill: 'red' } },
    { type: 'rect', x: 400, w: 100, h: 20, angle: Math.PI / 2, style: { fill: 'red' } },
  ])
  expect(hits(byId(a)!, [50, 30], 4)).toBe(false)
  expect(hits(byId(a)!, [50, 30], 4, true)).toBe(true)
  expect(hits(byId(a)!, [2, 30], 4)).toBe(true)
  expect(hits(byId(b)!, [250, 30], 0)).toBe(true)
  expect(hits(byId(b)!, [203, 3], 0)).toBe(false)
  expect(hits(byId(c)!, [450, 50], 0)).toBe(true)
  expect(hits(byId(c)!, [410, 10], 0)).toBe(false)
})

test('resizing a rotated box keeps the opposite corner where it is', () => {
  const box = { x: 10, y: 20, w: 100, h: 50 }, angle = 0.7
  const next = resizeBox(box, angle, 'se', [30, 40])
  near(corners(next, angle)[0], corners(box, angle)[0])
  near(corners(next, angle)[2], [corners(box, angle)[2][0] + 30, corners(box, angle)[2][1] + 40])
  near(centerOf(resizeBox(box, angle, 'e', [30, 40], { fromCenter: true })), centerOf(box))
  const small = resizeBox(box, 0, 'nw', [500, 500], { min: { w: 40, h: 30 } })
  expect(small).toEqual({ x: 70, y: 40, w: 40, h: 30 })
  const kept = resizeBox(box, 0, 'se', [100, 0], { ratio: true })
  expect(kept.w / kept.h).toBeCloseTo(2)
})

test('snapping prefers a neighbour and falls back to the grid per axis', () => {
  const s = snapOffset([98], [33], { x: 98, y: 33, w: 0, h: 0 }, [{ x: 101, y: 500, w: 50, h: 50 }], 6, 10)
  expect([s.dx, s.dy]).toEqual([3, -3])
  expect(s.guides).toHaveLength(1)
})

test('bound ends stop at the outline and follow the element', () => {
  const a = rect(0, 0), b = rect(300, 0), id = connect(a, b, { routing: 'straight' })
  near(routeOf(line(id)).pts[0], [100, 30])
  near(routeOf(line(id)).pts[1], [300, 30])
  updateElements({ [b]: { x: 0, y: 200 } })
  near(routeOf(line(id)).pts[0], [50, 60])
  near(routeOf(line(id)).pts[1], [50, 200])
  updateElements({ [b]: { x: 300, y: 0, angle: Math.PI / 2 } })
  near(routeOf(line(id)).pts[1], [320, 30])
})

test('row ports attach at the row, on the side facing the other end', () => {
  const column = (id: string) => ({ id, name: id, dataType: 'uuid', pk: false, fk: false, unique: false, nullable: false })
  const [a, b] = addElements([
    { type: 'table', columns: [column('x'), column('y')] },
    { type: 'table', x: 600, columns: [column('z')] },
  ])
  const id = connect(a, b, { fromPort: 'y', toPort: 'z' }), { pts } = routeOf(line(id)), table = fit(byId(a)!)
  expect(pts[0][0]).toBeCloseTo(table.w)
  expect(pts[0][1]).toBeGreaterThan(table.h / 2)
  expect(pts.at(-1)![0]).toBeCloseTo(600)
  expect(square(pts)).toBe(true)
  const hit = bindAt([table.w - 2, pts[0][1] + 3], 1)
  expect(hit!.binding.portId).toBe('y')
})

test('elbows are right-angled, leave perpendicular to the side and avoid both boxes', () => {
  const A = { x: 0, y: 0, w: 100, h: 60 }, B = { x: 300, y: 200, w: 100, h: 60 }
  const crosses = (pts: Point[], o: typeof A) => pts.slice(1).some((p, i) => {
    const q = pts[i], x = [p[0], q[0]].sort((m, n) => m - n), y = [p[1], q[1]].sort((m, n) => m - n)
    return x[1] > o.x + 0.1 && x[0] < o.x + o.w - 0.1 && y[1] > o.y + 0.1 && y[0] < o.y + o.h - 0.1
  })
  const sides: { dir: Point; p: (b: typeof A) => Point }[] = [
    { dir: [1, 0], p: (b) => [b.x + b.w, b.y + 30] }, { dir: [-1, 0], p: (b) => [b.x, b.y + 30] },
    { dir: [0, 1], p: (b) => [b.x + 50, b.y + b.h] }, { dir: [0, -1], p: (b) => [b.x + 50, b.y] },
  ]
  for (const s of sides) for (const t of sides) {
    const pts = routeElbow([{ p: s.p(A), dir: s.dir, box: A }], [{ p: t.p(B), dir: t.dir, box: B }])
    expect(square(pts)).toBe(true)
    expect(crosses(pts, A) || crosses(pts, B)).toBe(false)
    near(pts[0], s.p(A))
    near(pts.at(-1)!, t.p(B))
    expect((pts[1][0] - pts[0][0]) * s.dir[0] + (pts[1][1] - pts[0][1]) * s.dir[1]).toBeGreaterThan(0)
  }
  // Facing sides meet halfway.
  expect(routeElbow([{ p: [100, 30], dir: [1, 0], box: A }], [{ p: [300, 230], dir: [-1, 0], box: B }]))
    .toEqual([[100, 30], [200, 30], [200, 230], [300, 230]])
})

test('a bent elbow keeps its bend while its ends move', () => {
  const a = rect(0, 0), b = rect(300, 200), id = connect(a, b)
  const bent = moveSegment(routeOf(line(id)).pts, 1, [240, 100])
  expect(bent[1][0]).toBe(240)
  updateElements({ [id]: { x: 0, y: 0, points: bent }, [b]: { y: 400 } })
  const { pts } = routeOf(line(id))
  expect(square(pts)).toBe(true)
  expect(pts[1][0]).toBe(240)
  near(pts.at(-1)!, [300, 430])
  // Sliding an end segment leaves the ends in place.
  const split = moveSegment([[0, 0], [100, 0]], 0, [50, 40])
  expect(split[0]).toEqual([0, 0])
  expect(split.at(-1)).toEqual([100, 0])
  expect(square(split)).toBe(true)
})

test('deleting an element leaves its arrows where they were drawn, in one undo step', () => {
  const a = rect(0, 0), b = rect(300, 0), id = connect(a, b), { pts } = routeOf(line(id))
  removeElements([b])
  expect(line(id).end).toBeNull()
  near(routeOf(line(id)).pts.at(-1)!, pts.at(-1)!)
  undo()
  expect(elements()).toHaveLength(3)
})

test('bounds include rotation and routed arrows', () => {
  const a = rect(0, 0, 100, 20), b = rect(300, 0, 100, 20)
  updateElements({ [a]: { angle: Math.PI / 2 } })
  expect(boundsOf([byId(a)!]).h).toBeCloseTo(100)
  const arrow = boundsOf([byId(connect(a, b, { routing: 'straight' }))!])
  expect(arrow.x).toBeCloseTo(60)
  expect(arrow.w).toBeCloseTo(240)
})

test('elements join the innermost frame they are dropped in, and frames nest by size', () => {
  const [big, small] = addElements([{ type: 'frame', w: 1000, h: 1000 }, { type: 'frame', x: 100, y: 100, w: 300, h: 300 }])
  const a = rect(150, 150)
  adopt([big, small, a])
  expect(byId(a)!.frameId).toBe(small)
  expect(byId(small)!.frameId).toBe(big)
  expect(byId(big)!.frameId).toBeNull()
})

test('distribute evens out gaps, flip mirrors positions', () => {
  const ids = [rect(0, 0), rect(110, 0), rect(400, 0)]
  run('edit.selectAll')
  run('arrange.distributeX')
  expect(byId(ids[1])!.x).toBeCloseTo(200)
  run('arrange.flipX')
  expect(byId(ids[0])!.x).toBeCloseTo(400)
})

test('wrapping breaks at spaces and hyphens, and splits words that are too long', () => {
  const width = (s: string) => s.length
  expect(wrap('one two three', 7, width)).toEqual(['one two', 'three'])
  expect(wrap('load-balancer', 6, width)).toEqual(['load-', 'balanc', 'er'])
  expect(wrap('', 5, width)).toEqual([''])
})
